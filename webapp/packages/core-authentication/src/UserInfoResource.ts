/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable, runInAction, toJS } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { AutoRunningTask, type ISyncExecutor, type ITask, SyncExecutor, whileTask } from '@cloudbeaver/core-executor';
import { type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { SessionResource } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type FederatedAuthInfo, type AuthInfo, type AuthLogoutQuery, AuthStatus, type UserInfo } from '@cloudbeaver/core-sdk';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause, Effect, Option, Semaphore } from 'effect';
import { AsyncResult, type Atom, AtomRegistry } from 'effect/reactivity';

import { AUTH_PROVIDER_LOCAL_ID } from './AUTH_PROVIDER_LOCAL_ID.js';
import { AuthProviderService } from './AuthProviderService.js';
import { ActiveUserReadSuperseded, captureActiveUserRead } from './Effect/compatibility/readActiveUser.js';
import { captureAuthentication } from './Effect/compatibility/captureAuthentication.js';
import { captureActiveUserWrite } from './Effect/compatibility/captureActiveUserWrite.js';
import { ActiveUser } from './Effect/domain/ActiveUser.js';
import { Authentication } from './Effect/domain/Authentication.js';
import { UserConfiguration } from './Effect/domain/UserConfiguration.js';
import { activeUserMetadataRevision, activeUserRecord, activeUserSnapshot } from './Effect/state/activeUserState.js';
import type { ELMRole } from './ELMRole.js';
import type { IAuthCredentials } from './IAuthCredentials.js';

export type UserLogoutInfo = AuthLogoutQuery['result'];

export interface ILoginOptions {
  credentials?: IAuthCredentials;
  configurationId?: string;
  linkUser?: boolean;
  forceSessionsLogout?: boolean;
}

export type IFederatedLoginOptions = Omit<ILoginOptions, 'credentials'>;

export const ANONYMOUS_USER_ID = 'anonymous';
export const UNAUTHORIZED_ID = 'unauthorized';

interface IActiveUserFlight {
  readonly transition: number;
  session?: EffectSession;
  readonly promise: Promise<UserInfo | null>;
}

@injectable(() => [AuthProviderService, SessionResource, EffectCompatibilityBootstrap])
export class UserInfoResource {
  readonly onUserChange: ISyncExecutor<string> = new SyncExecutor();
  readonly onException: ISyncExecutor<Error> = new SyncExecutor();
  readonly onDataUpdate: ISyncExecutor = new SyncExecutor();
  readonly onDataOutdated: ISyncExecutor = new SyncExecutor();
  readonly onSessionRetired: ISyncExecutor = new SyncExecutor();
  private readonly changed = observable.box(0);
  private lastAcceptedId = UNAUTHORIZED_ID;
  private transitionRevision = 0;
  private readonly authWrites = Semaphore.makeUnsafe(1);
  private readonly lane = Semaphore.makeUnsafe(1);
  private readonly uncertainPreferences = new Set<string>();
  private flight?: IActiveUserFlight;
  private suppressSessionInvalidation = false;

  private get session(): EffectSession | undefined {
    const session = this.effectCompatibilityBootstrap.applicationIfInitialized?.current;
    return session?.active ? session : undefined;
  }

  get data(): UserInfo | null {
    return this.snapshot?.user ?? null;
  }

  get configurationReceipt(): object | null {
    return this.session?.registry.get(activeUserRecord).configurationReceipt ?? null;
  }

  private get snapshot(): Atom.Type<typeof activeUserSnapshot> | undefined {
    this.changed.get();
    return this.session?.registry.get(activeUserSnapshot);
  }

  get authRole(): ELMRole | undefined {
    return this.data?.authRole as ELMRole | undefined;
  }

  get teams() {
    return this.data?.teams || [];
  }

  get parametersAvailable() {
    return this.data !== null;
  }

  constructor(
    private readonly authProviderService: AuthProviderService,
    private readonly sessionResource: SessionResource,
    private readonly effectCompatibilityBootstrap: EffectCompatibilityBootstrap,
  ) {}

  observe(): () => void {
    const application = this.effectCompatibilityBootstrap.application;
    let unsubscribeUser: (() => void) | undefined;
    let previous: EffectSession | undefined;
    const notify = () => runInAction(() => this.changed.set(this.changed.get() + 1));
    const unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        unsubscribeUser?.();
        const next = result._tag === 'Success' && result.value.active ? result.value : undefined;
        unsubscribeUser = next?.registry.subscribe(activeUserSnapshot, notify);
        const retired = previous && previous !== next;
        previous = next;

        if (retired) {
          this.onSessionRetired.execute();
        }

        notify();
      },
      { immediate: true },
    );
    const invalidate = () => {
      const session = this.session;

      if (session && !this.suppressSessionInvalidation) {
        session.registry.update(activeUserRecord, state => ({ ...state, revision: state.revision + 1 }));
        this.notifyOutdated(session);
      }
    };
    this.sessionResource.onDataOutdated.addHandler(invalidate);

    return () => {
      unsubscribe();
      unsubscribeUser?.();
      this.sessionResource.onDataOutdated.removeHandler(invalidate);
    };
  }

  isLoading(): boolean {
    return this.snapshot?.loading ?? false;
  }

  loader(): ILoadableState {
    const getException = () => {
      const result = this.snapshot?.result;
      return this.snapshot?.failed && result?._tag === 'Failure' ? asError(Cause.squash(result.cause)) : null;
    };
    return {
      get exception() {
        return getException();
      },
      isLoaded: () => this.snapshot?.loaded === true,
      isOutdated: () => this.snapshot?.fresh !== true,
      isError: () => this.snapshot?.failed === true,
      isLoading: () => this.isLoading(),
      load: async () => {
        await this.load();
      },
      reload: async () => {
        await this.load(true);
      },
    };
  }

  captureSessionAdmission(): () => boolean {
    const session = this.session;
    const revision = this.transitionRevision;
    return () => session?.active === true && this.transitionRevision === revision && this.session === session;
  }

  isAnonymous(): this is { data: UserInfo } {
    return this.data?.isAnonymous === true;
  }

  isAuthenticated(): this is { data: UserInfo } {
    return !!this.data && !this.isAnonymous();
  }

  hasAccess(): this is { data: UserInfo } {
    return this.isAnonymous() || this.isAuthenticated();
  }

  isLinked(provideId: string): boolean {
    return this.data?.linkedAuthProviders.includes(provideId) || false;
  }

  getId(): string {
    return this.data?.userId || UNAUTHORIZED_ID;
  }

  hasToken(providerId: string, configurationId?: string): boolean {
    if (providerId === AUTH_PROVIDER_LOCAL_ID) {
      return true;
    }

    if (!this.data) {
      return false;
    }

    // TODO: will be changed due wrong origin in authTokens
    return this.data.authTokens.some(
      token => token.authProvider === providerId && (configurationId === undefined || token.authConfiguration === configurationId),
    );
  }

  async login(provider: string, { credentials, configurationId, linkUser, forceSessionsLogout }: ILoginOptions): Promise<AuthInfo> {
    const attempt = this.captureAuthentication();
    const input = credentials && structuredClone(toJS(credentials));

    return await this.inAuthLane(async () => {
      const processed = input ? await this.authProviderService.processCredentials(provider, input) : undefined;
      const authInfo = await attempt.run(
        Effect.flatMap(Authentication, auth =>
          auth.login({
            provider,
            configuration: configurationId,
            credentials: processed?.credentials,
            linkUser,
            forceSessionsLogout,
          }),
        ),
      );

      if (attempt.isCurrent() && authInfo.userTokens && authInfo.authStatus === AuthStatus.Success) {
        await this.syncData();
      }

      return structuredClone(authInfo) as unknown as AuthInfo;
    });
  }

  async requestFederatedLogin(
    provider: string,
    { configurationId, linkUser, forceSessionsLogout }: IFederatedLoginOptions,
  ): Promise<FederatedAuthInfo> {
    const attempt = this.captureAuthentication();
    const result = await attempt.run(
      Effect.flatMap(Authentication, auth =>
        auth.requestFederatedLogin({
          provider,
          configuration: configurationId,
          linkUser,
          forceSessionsLogout,
        }),
      ),
    );

    if (!attempt.isCurrent()) {
      throw new ActiveUserReadSuperseded('The federated login request was superseded');
    }

    return structuredClone(result) as unknown as FederatedAuthInfo;
  }

  autoLogin(authId: string, linkUser?: boolean): ITask<UserInfo | null> {
    let activeTask: ITask<AuthInfo> | undefined;
    let cancelled = false;

    return new AutoRunningTask<UserInfo | null>(
      async () => {
        const attempt = captureAuthentication(this.effectCompatibilityBootstrap.applicationIfInitialized?.current, () => !cancelled);
        activeTask = whileTask<AuthInfo>(
          authInfo => {
            if (authInfo.authStatus === AuthStatus.Success) {
              return true;
            } else if (authInfo.authStatus === AuthStatus.Error) {
              throw new Error('Authentication error');
            }

            return false;
          },
          async () => {
            const authInfo = await attempt.run(Effect.flatMap(Authentication, auth => auth.readStatusFresh({ authId, linkUser })));

            if (!attempt.isCurrent()) {
              throw new ActiveUserReadSuperseded('The authentication status read was superseded');
            }

            return structuredClone(authInfo) as unknown as AuthInfo;
          },
          1000,
          undefined,
          5 * 60 * 1000,
        );

        const authInfo = await activeTask;

        if (!cancelled && attempt.isCurrent() && authInfo.userTokens && authInfo.authStatus === AuthStatus.Success) {
          await this.syncData();
        }

        return this.data;
      },
      () => {
        cancelled = true;
        activeTask?.cancel();
      },
    );
  }

  async logout(provider?: string, configuration?: string): Promise<AuthLogoutQuery> {
    const attempt = this.captureAuthentication();

    return await this.inAuthLane(async () => {
      const result = await attempt.run(Effect.flatMap(Authentication, auth => auth.logout({ provider, configuration })));

      if (attempt.isCurrent()) {
        await this.syncData();
      }

      return { result: { redirectLinks: result.redirectLinks.map(link => ({ ...link })) } };
    });
  }

  private captureAuthentication() {
    return captureAuthentication(this.effectCompatibilityBootstrap.applicationIfInitialized?.current);
  }

  private inAuthLane<A>(run: () => Promise<A>): Promise<A> {
    return Effect.runPromise(this.authWrites.withPermit(Effect.tryPromise({ try: run, catch: cause => cause })));
  }

  async updatePreferences(preferences: Record<string, any>): Promise<UserInfo | null> {
    const scope = this.captureUserWrite();
    const input = structuredClone(toJS(preferences));

    await this.applyUserWrite(scope, async () => {
      const user = await scope.update(async dispatched => {
        const result = await scope.run(
          Effect.flatMap(ActiveUser, active => active.updatePreferences({ preferences: input })),
          dispatched,
        );

        if (result.userId !== scope.userId) {
          throw new Error('The preferences reply did not match the active user');
        }

        return structuredClone(result) as unknown as UserInfo;
      });

      if (scope.session && scope.isCurrent()) {
        scope.session.registry.update(activeUserRecord, state => ({ ...state, result: AsyncResult.success(user), configurationReceipt: {} }));
      }
    });

    return scope.isCurrent() ? this.data : null;
  }

  async setConfigurationParameter(key: string, value: unknown): Promise<UserInfo | null> {
    const input = structuredClone(toJS(value));
    const scope = await this.loadParameterScope();

    if (!scope) {
      return null;
    }

    await this.applyUserWrite(scope, async () => {
      await this.writeParameter(scope, key, input);

      if (scope.session && scope.isCurrent() && this.patchParameter(scope.session, key, { value: input })) {
        this.notifyOutdated(scope.session);
      }
    });

    return scope.isCurrent() ? this.data : null;
  }

  async updateLocalPassword(oldPassword: string, newPassword: string): Promise<void> {
    const scope = this.captureUserWrite();
    const input = { oldPassword: this.authProviderService.hashValue(oldPassword), newPassword: this.authProviderService.hashValue(newPassword) };

    await this.applyUserWrite(scope, async () => {
      const acknowledged = await scope.run(Effect.flatMap(ActiveUser, active => active.changeLocalPassword(input)));

      if (!acknowledged) {
        throw new Error('The password change was not acknowledged');
      }
    });
  }

  async deleteConfigurationParameter(key: ResourceKeySimple<string>): Promise<UserInfo | null> {
    const names = [...new Set(ResourceKeyUtils.toArray(key))];
    const scope = await this.loadParameterScope();

    if (!scope) {
      return null;
    }

    await this.applyUserWrite(scope, async () => {
      let confirmed = false;

      try {
        for (const name of names) {
          await this.writeParameter(scope, name, null);

          if (scope.session && scope.isCurrent() && this.patchParameter(scope.session, name)) {
            confirmed = true;
          }
        }
      } finally {
        if (confirmed && scope.session && scope.isCurrent()) {
          this.notifyOutdated(scope.session);
        }
      }
    });

    return scope.isCurrent() ? this.data : null;
  }

  private captureUserWrite() {
    const session = this.effectCompatibilityBootstrap.applicationIfInitialized?.current;
    const userId = this.data?.userId;
    const revision = this.transitionRevision;

    if (!userId) {
      throw new Error('There is no active user for the requested change');
    }

    const scope = captureActiveUserWrite(session, () => this.transitionRevision === revision && this.data?.userId === userId);
    const update = async <A>(operation: (dispatched: () => void) => Promise<A>) => {
      if (this.uncertainPreferences.has(userId)) {
        const current = await captureActiveUserRead(session, scope.isCurrent).read();

        if (current?.userId !== userId) {
          throw new Error('The preferences query did not confirm the active user');
        }
      }

      let entered = false;

      try {
        const result = await operation(() => {
          entered = true;
        });

        this.uncertainPreferences.delete(userId);

        return result;
      } catch (error) {
        if (entered) {
          this.uncertainPreferences.add(userId);
        }

        throw error;
      }
    };

    return { ...scope, session, userId, update };
  }

  private async loadParameterScope() {
    const session = this.effectCompatibilityBootstrap.applicationIfInitialized?.current;
    const revision = this.transitionRevision;
    const userId = this.data?.userId;
    await this.load();

    if (!this.parametersAvailable) {
      return undefined;
    }

    if (!session?.active || revision !== this.transitionRevision || (userId !== undefined && userId !== this.data?.userId)) {
      throw new Error('The active user parameter change was superseded');
    }

    return this.captureUserWrite();
  }

  private async writeParameter(scope: ReturnType<UserInfoResource['captureUserWrite']>, name: string, value: unknown): Promise<void> {
    await scope.update(async dispatched => {
      const acknowledged = await scope.run(
        Effect.flatMap(UserConfiguration, configuration => configuration.setParameter({ name, value })),
        dispatched,
      );

      if (!acknowledged) {
        throw new Error('The user parameter change was not acknowledged');
      }
    });
  }

  private async applyUserWrite(scope: ReturnType<UserInfoResource['captureUserWrite']>, operation: () => Promise<void>): Promise<void> {
    await this.serial(async () => {
      const { session } = scope;

      if (!session || !scope.isCurrent()) {
        throw new ActiveUserReadSuperseded('The active user write was superseded');
      }

      session.registry.update(activeUserRecord, state => ({ ...state, writing: true }));

      try {
        await operation();
      } finally {
        if (session.active) {
          session.registry.update(activeUserRecord, state => ({ ...state, writing: false }));
        }
      }

      if (scope.isCurrent()) {
        this.onDataUpdate.execute();
      }
    });
  }

  getConfigurationParameter(key: string): any {
    return this.data?.configurationParameters[key];
  }

  async syncData(): Promise<void> {
    const transition = ++this.transitionRevision;
    const rotation = this.effectCompatibilityBootstrap.resetSession();
    await this.beginRead(transition, undefined, rotation);
  }

  async load(force = false): Promise<UserInfo | null> {
    const session = this.session;
    const previous = session?.registry.get(activeUserSnapshot);
    const transition = this.transitionRevision;
    const flight = this.flight;

    if (!force && previous?.fresh) {
      return previous.user;
    }

    if (flight?.transition === transition && (flight.session === undefined || flight.session === session)) {
      return flight.promise;
    }

    if (!force && previous?.failed && previous.result._tag === 'Failure') {
      throw Cause.squash(previous.result.cause);
    }

    return this.beginRead(transition, session, undefined, force);
  }

  private beginRead(transition: number, started?: EffectSession, rotation?: Promise<void>, force = false): Promise<UserInfo | null> {
    const flight: IActiveUserFlight = {
      transition,
      session: started,
      // The Effect runner can acquire the lane synchronously. Publish the flight before it starts.
      promise: Promise.resolve().then(() => this.serial(() => this.readAndPublish(flight, started, rotation, force))),
    };

    this.flight = flight;

    return flight.promise.finally(() => {
      if (this.flight === flight) {
        this.flight = undefined;
      }
    });
  }

  private async readAndPublish(
    flight: IActiveUserFlight,
    started?: EffectSession,
    rotation?: Promise<void>,
    force = false,
  ): Promise<UserInfo | null> {
    const current = () => this.transitionRevision === flight.transition;
    let target: EffectSession | undefined;
    let read: ReturnType<typeof captureActiveUserRead> | undefined;
    let previous: AsyncResult.AsyncResult<UserInfo | null, unknown> | undefined;
    let waiting: AsyncResult.AsyncResult<UserInfo | null, unknown> | undefined;
    let revision: number | undefined;

    const bind = (session: EffectSession) => {
      target = session;
      read = captureActiveUserRead(session, current);
      read.assertCurrent();
      flight.session = session;
      revision = session.registry.get(activeUserRecord).revision;
      previous = session.registry.get(activeUserRecord).result;
      const result = AsyncResult.waiting(previous);
      waiting = result;
      session.registry.update(activeUserRecord, state => ({ ...state, result }));
      return read;
    };

    const readCurrent = async (session: EffectSession, attempt: ReturnType<typeof captureActiveUserRead>) => {
      while (true) {
        attempt.assertCurrent();
        const readRevision = session.registry.get(activeUserRecord).revision;
        revision = readRevision;
        const data = await this.readUser(attempt);
        attempt.assertCurrent();

        if (session.registry.get(activeUserRecord).revision === readRevision) {
          return { data, revision: readRevision };
        }
      }
    };

    try {
      await rotation;
      target = started ?? (await this.captureSession());

      if (!target.active || !current()) {
        throw new ActiveUserReadSuperseded('The active user read was superseded');
      }

      const view = target.registry.get(activeUserSnapshot);

      if (!force && !rotation && view.fresh) {
        return view.user;
      }

      let attempt = bind(target);
      if (!rotation) {
        await this.sessionResource.load();
      }

      attempt.assertCurrent();
      let accepted = await readCurrent(target, attempt);

      attempt.assertCurrent();
      while (target.registry.get(activeUserRecord).revision !== accepted.revision) {
        accepted = await readCurrent(target, attempt);
        attempt.assertCurrent();
      }

      attempt.assertCurrent();

      if (!rotation && (accepted.data?.userId || UNAUTHORIZED_ID) !== this.lastAcceptedId) {
        flight.session = undefined;
        await this.effectCompatibilityBootstrap.resetSession();
        target = await this.captureSession();
        attempt = bind(target);
        accepted = await readCurrent(target, attempt);
      }

      attempt.assertCurrent();

      if (rotation) {
        this.suppressSessionInvalidation = true;
        try {
          this.sessionResource.markOutdated();
        } finally {
          this.suppressSessionInvalidation = false;
        }
        attempt.assertCurrent();
      }

      attempt.assertCurrent();
      while (target.registry.get(activeUserRecord).revision !== accepted.revision) {
        accepted = await readCurrent(target, attempt);
        attempt.assertCurrent();
      }

      attempt.assertCurrent();

      this.publishUser(target, accepted.data, accepted.revision, attempt.isCurrent);
      attempt.assertCurrent();
      return accepted.data;
    } catch (cause) {
      if (target?.active && current() && read?.isCurrent() && previous && revision !== undefined) {
        const result =
          cause instanceof ActiveUserReadSuperseded
            ? previous
            : AsyncResult.failureWithPrevious<UserInfo | null, unknown>(Cause.fail(cause), { previous: Option.some(previous) });
        const settled = revision;
        target.registry.update(activeUserRecord, state => (state.result === waiting ? { ...state, result, settled } : state));
      }
      throw cause;
    }
  }

  private serial<A>(operation: () => Promise<A>): Promise<A> {
    return Effect.runPromise(this.lane.withPermit(Effect.tryPromise({ try: operation, catch: cause => cause })));
  }

  private async captureSession(): Promise<EffectSession> {
    const application = this.effectCompatibilityBootstrap.application;
    return this.effectCompatibilityBootstrap.runPromise(
      Effect.flatMap(AtomRegistry.AtomRegistry, registry => {
        const candidate = application.current;
        return candidate?.active && candidate.registry === registry
          ? Effect.succeed(candidate)
          : Effect.fail(new ActiveUserReadSuperseded('The active user session is unavailable'));
      }),
    );
  }

  private async readUser(read: ReturnType<typeof captureActiveUserRead>): Promise<UserInfo | null> {
    read.assertCurrent();

    try {
      return await read.read();
    } catch (error) {
      read.assertCurrent();

      if (error instanceof Error && !(error instanceof ActiveUserReadSuperseded)) {
        this.onException.execute(error);
      }

      throw error;
    }
  }

  private patchParameter(session: EffectSession, name: string, next?: { readonly value: unknown }): boolean {
    const user = session.registry.get(activeUserSnapshot).user;
    if (!user) {
      return false;
    }

    const configurationParameters = { ...user.configurationParameters };
    if (next) {
      Object.defineProperty(configurationParameters, name, { value: next.value, enumerable: true, configurable: true, writable: true });
    } else {
      delete configurationParameters[name];
    }
    session.registry.update(activeUserRecord, state => ({ ...state, result: AsyncResult.success({ ...user, configurationParameters }) }));
    return true;
  }

  private notifyOutdated(session: EffectSession): void {
    session.registry.update(activeUserMetadataRevision, value => value + 1);
    this.onDataOutdated.execute();
  }

  private publishUser(session: EffectSession, data: UserInfo | null, revision: number, current: () => boolean): void {
    const previous = this.lastAcceptedId;
    const accepted = data?.userId || UNAUTHORIZED_ID;
    this.lastAcceptedId = accepted;
    session.registry.update(activeUserRecord, state => ({
      ...state,
      result: AsyncResult.success(data),
      settled: revision,
      configurationReceipt: {},
    }));

    if (current() && previous !== accepted) {
      this.onUserChange.execute(accepted);
    }

    if (current()) {
      this.onDataUpdate.execute();
    }
  }
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause), { cause });
}
