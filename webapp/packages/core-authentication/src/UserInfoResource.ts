/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable, runInAction, toJS } from 'mobx';

import { AutoRunningTask, type ISyncExecutor, type ITask, SyncExecutor, whileTask } from '@cloudbeaver/core-executor';
import { type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { type ActiveUserQuery, UNAUTHORIZED_ID } from './Effect/state/ActiveUserQuery.js';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { type FederatedAuthInfo, type AuthInfo, type AuthLogoutQuery, AuthStatus, type UserInfo } from '@cloudbeaver/core-sdk';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { Cause, Effect, Semaphore } from 'effect';
import { AsyncResult, type Atom } from 'effect/reactivity';

import { hasAuthToken } from './Effect/domain/hasAuthToken.js';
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
export { UNAUTHORIZED_ID };

export class UserInfoResource {
  readonly onUserChange: ISyncExecutor<string>;
  readonly onException: ISyncExecutor<Error>;
  readonly onDataUpdate: ISyncExecutor;
  readonly onDataOutdated: ISyncExecutor;
  readonly onSessionRetired: ISyncExecutor = new SyncExecutor();
  private readonly changed = observable.box(0);
  private readonly authWrites = Semaphore.makeUnsafe(1);
  private readonly uncertainPreferences = new Set<string>();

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

  get teams(): UserInfo['teams'] {
    return this.data?.teams || [];
  }

  get parametersAvailable(): boolean {
    return this.data !== null;
  }

  constructor(
    private readonly authProviderService: AuthProviderService,
    private readonly effectCompatibilityBootstrap: EffectCompatibilityBootstrap,
    private readonly query: ActiveUserQuery,
    events: Pick<UserInfoResource, 'onUserChange' | 'onException' | 'onDataUpdate' | 'onDataOutdated'>,
  ) {
    this.onUserChange = events.onUserChange;
    this.onException = events.onException;
    this.onDataUpdate = events.onDataUpdate;
    this.onDataOutdated = events.onDataOutdated;
  }

  observe(): () => void {
    const releaseQuery = this.query.observe();
    const releaseProjection = this.observeProjection();

    return () => {
      releaseProjection();
      releaseQuery();
    };
  }

  observeProjection(): () => void {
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

    return () => {
      unsubscribe();
      unsubscribeUser?.();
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
    const revision = this.query.generation;

    return () => session?.active === true && this.query.generation === revision && this.session === session;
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

  getId(): string {
    return this.data?.userId || UNAUTHORIZED_ID;
  }

  hasToken(providerId: string, configurationId?: string): boolean {
    return hasAuthToken(this.data, providerId, configurationId);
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
    const revision = this.query.generation;

    if (!userId) {
      throw new Error('There is no active user for the requested change');
    }

    const scope = captureActiveUserWrite(session, () => this.query.generation === revision && this.data?.userId === userId);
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
    const revision = this.query.generation;
    const userId = this.data?.userId;
    await this.load();

    if (!this.parametersAvailable) {
      return undefined;
    }

    if (!session?.active || revision !== this.query.generation || (userId !== undefined && userId !== this.data?.userId)) {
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

  syncData(): Promise<void> {
    return Effect.runPromise(this.query.rotate);
  }

  load(force = false): Promise<UserInfo | null> {
    return Effect.runPromise(this.query.read(this.session, force));
  }

  private serial<A>(operation: () => Promise<A>): Promise<A> {
    return Effect.runPromise(this.query.serialize(Effect.tryPromise({ try: operation, catch: cause => cause })));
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
}

function asError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause), { cause });
}
