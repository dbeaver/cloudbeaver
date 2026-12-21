/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import type { SessionState } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect, Option } from 'effect';
import { Atom, AsyncResult, AtomRegistry } from 'effect/reactivity';

import { SessionExpireService } from '../../SessionExpireService.js';
import { serverSessionState } from '../state/serverSessionState.js';
import { readSessionReadiness } from '../state/sessionReadiness.js';
import type { SessionAction } from '../state/SessionAction.js';
import type { ServerSessionState } from '../state/createServerSessionState.js';
import { SessionProjectionSuperseded } from './errors/SessionProjectionSuperseded.js';
import { type EffectApplicationOwner, EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { activateSessionPermissionInputs } from './activateSessionPermissionInputs.js';

type SessionRead<A> = { isCurrent(): boolean; run(signal?: AbortSignal): Promise<A> };

const sessionState = Effect.flatMap(Atom.get(serverSessionState), state =>
  state ? Effect.succeed(state) : Effect.die(new Error('Server session bindings are not initialized')),
);

@injectable(() => [EffectCompatibilityBootstrap, LocalizationService, SessionExpireService])
export class ServerSessionBootstrap extends Bootstrap {
  private application?: EffectApplicationOwner['application'];
  private unsubscribeInputs?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly localizationService: LocalizationService,
    private readonly sessionExpireService: SessionExpireService,
  ) {
    super();
  }

  override register(): void {
    this.application = this.runtime.application;
  }

  override load(): Promise<void> {
    const application = this.runtime.application;
    const expiry = this.sessionExpireService;
    let activation = Promise.resolve();
    this.unsubscribeInputs = application.registry.subscribe(
      application.session,
      result => {
        if (result._tag !== 'Success') {
          return;
        }

        const target = result.value;

        if (!target.active || application.current !== target) {
          return;
        }

        activation = Effect.runPromise(
          target.activate(
            activateSessionPermissionInputs({
              currentLocale: () => this.localizationService.currentLanguage,
              isExpired: () => !target.active || this.sessionExpireService.expired,
              expiry: {
                get expired() {
                  return !target.active || expiry.getExpiredSnapshot();
                },
                getExpiredSnapshot: () => !target.active || expiry.getExpiredSnapshot(),
                subscribeExpired: listener => {
                  const release = expiry.subscribeExpired(listener);
                  const detach = target.subscribeRetirement(listener);

                  return () => {
                    detach();
                    release();
                  };
                },
              },
            }),
          ),
        );

        void activation.catch(error => {
          if (target.active && application.current === target) {
            console.error(error);
          }
        });
      },
      { immediate: true },
    );

    return activation;
  }

  readSnapshot(signal?: AbortSignal): Promise<SessionState> {
    return this.runtime.runPromise(
      Effect.flatMap(sessionState, state => state.readSnapshot(this.localizationService.currentLanguage)),
      signal,
    );
  }

  refreshSnapshot(signal?: AbortSignal): Promise<SessionState> {
    return this.capture(state => state.refreshSnapshot(this.localizationService.currentLanguage)).run(signal);
  }

  captureRead(): SessionRead<SessionState> {
    return this.capture(state => state.readSnapshot(this.localizationService.currentLanguage));
  }

  captureValidityRead(): { isCurrent(): boolean; run(): Promise<SessionState> } {
    return this.capture((state, enter) => state.readFresh.pipe(Effect.provideService(GraphQLRequestAdmission, { enter })));
  }

  readFresh(signal?: AbortSignal): Promise<SessionState> {
    return this.runtime.runPromise(
      Effect.flatMap(sessionState, state => state.readFresh),
      signal,
    );
  }

  readPermissionsFresh(signal?: AbortSignal): Promise<readonly (string | null)[]> {
    return this.capture(state => state.readPermissionsFresh).run(signal);
  }

  changeLanguage(locale: string, signal?: AbortSignal): Promise<SessionState | null> {
    return this.captureLanguage(locale).run(signal);
  }

  captureLanguage(locale: string): SessionRead<SessionState | null> {
    return this.capture(state => state.changeLanguage(locale, this.localizationService.currentLanguage));
  }

  captureEvent(event: unknown): SessionRead<Effect.Success<ReturnType<ServerSessionState['applyEvent']>>> {
    return this.capture(state => state.applyEvent(event));
  }

  capturePermissions(refresh = false): SessionRead<readonly string[]> {
    const target = this.application?.current;
    return this.capture(state =>
      target
        ? Effect.andThen(readSessionReadiness(target), refresh ? state.permissions.refreshSnapshot : state.permissions.readSnapshot)
        : Effect.interrupt,
    );
  }

  requestPermissionsSynchronization(): { readonly approve: () => boolean; readonly decline: () => boolean } {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;
    const capture = this.capture(state => state.permissions.readSnapshot);
    const request =
      target && state && capture.isCurrent()
        ? Effect.runSync(Effect.provideService(state.permissions.requestSynchronization, AtomRegistry.AtomRegistry, target.registry))
        : null;

    return {
      approve: () => {
        if (!target || !state || request === null || !capture.isCurrent()) {
          return false;
        }

        let accepted = false;
        Atom.batch(() => {
          accepted = Effect.runSync(
            Effect.provideService(state.permissions.approveSynchronization(request), AtomRegistry.AtomRegistry, target.registry),
          );

          if (accepted) {
            target.registry.update(state.revision, revision => revision + 1);
          }
        });

        return accepted;
      },
      decline: () => {
        if (!target || !state || request === null || !capture.isCurrent()) {
          return false;
        }

        return Effect.runSync(Effect.provideService(state.permissions.declineSynchronization(request), AtomRegistry.AtomRegistry, target.registry));
      },
    };
  }

  get permissionsSnapshot(): Atom.Type<ServerSessionState['permissions']['snapshot']> | null {
    const target = this.application?.isDisposed ? undefined : this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    return target && state ? target.registry.get(state.permissions.snapshot) : null;
  }

  invalidatePermissions(): void {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    if (target && state) {
      Effect.runSync(Effect.provideService(state.permissions.invalidate, AtomRegistry.AtomRegistry, target.registry));
    }
  }

  clearPermissions(): void {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    if (target && state) {
      Effect.runSync(Effect.provideService(state.permissions.clear, AtomRegistry.AtomRegistry, target.registry));
    }
  }

  get snapshot(): SessionState | null {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    return target && state ? Option.getOrNull(AsyncResult.value(target.registry.get(state.query))) : null;
  }

  isOutdated(): boolean {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    return !target || !state || target.registry.get(state.outdated);
  }

  private capture<A, E>(execute: (state: ServerSessionState, enter: () => void) => Effect.Effect<A, E, AtomRegistry.AtomRegistry>) {
    const application = this.application;
    const target = application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;
    const isCurrent = () =>
      application !== undefined &&
      target !== undefined &&
      target.active &&
      !application.isDisposed &&
      application.current === target &&
      target.registry.get(serverSessionState) === state;

    const enter = () => {
      if (!isCurrent() || !state) {
        throw new SessionProjectionSuperseded({ incarnation: target?.incarnation ?? null });
      }
    };

    return {
      isCurrent,
      run: async (signal?: AbortSignal): Promise<A> => {
        if (!target || !state || !isCurrent()) {
          throw new SessionProjectionSuperseded({ incarnation: target?.incarnation ?? null });
        }

        try {
          const value = await Effect.runPromise(target.run(execute(state, enter)), { signal });

          if (!isCurrent()) {
            throw new SessionProjectionSuperseded({ incarnation: target.incarnation });
          }

          return value;
        } catch (cause) {
          if (!isCurrent()) {
            throw new SessionProjectionSuperseded({ incarnation: target.incarnation, cause });
          }

          throw cause;
        }
      },
    };
  }

  invalidate(): void {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    if (target && state) {
      this.invalidatePermissions();
      target.registry.update(state.revision, value => value + 1);
    }
  }

  processAction(): SessionAction | null {
    const target = this.application?.current;
    const state = target?.active ? target.registry.get(serverSessionState) : null;

    if (!target || !state) {
      return null;
    }

    const action = target.registry.get(state.pendingAction);
    target.registry.set(state.pendingAction, null);

    return action ? structuredClone(action) : null;
  }

  protected override dispose(): void {
    this.unsubscribeInputs?.();
    this.unsubscribeInputs = undefined;
    this.application = undefined;
  }
}
