/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Effect, Exit, Scope } from 'effect';
import { AtomRegistry, type AsyncResult } from 'effect/reactivity';

import { ServerConfigResource } from '../../ServerConfigResource.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import { navigatorDefaultsState } from '../state/navigatorDefaultsBinding.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { NavigatorDefaultsBootstrap } from './NavigatorDefaultsBootstrap.js';

@injectable(() => [EffectCompatibilityBootstrap, NavigatorDefaultsBootstrap, ServerConfigResource])
export class NavigatorDefaultsCompatibilityBootstrap extends Bootstrap {
  private unsubscribe?: () => void;
  private active = false;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly defaults: NavigatorDefaultsBootstrap,
    private readonly serverConfigResource: ServerConfigResource,
  ) {
    super();
  }

  override load(): Promise<void> {
    this.active = true;
    const application = this.runtime.application;
    let activation = Promise.resolve();
    const acceptSession = (result: AsyncResult.AsyncResult<EffectSession, unknown>) => {
      this.defaults.resetObservation();

      if (result._tag !== 'Success') {
        return;
      }

      const target = result.value;
      const state = target.registry.get(navigatorDefaultsState);

      if (!state) {
        throw new Error('Navigator defaults bindings are not initialized');
      }

      const isCurrent = () =>
        this.active &&
        target.active &&
        !application.isDisposed &&
        application.current === target &&
        target.registry.get(navigatorDefaultsState) === state;

      const sync = (outdated: boolean) => {
        if (isCurrent()) {
          Effect.runSync(Effect.provideService(state.configurationChanged(outdated), AtomRegistry.AtomRegistry, target.registry));
        }
      };

      const outdated = () => sync(true);
      const updated = () => sync(false);
      const accept = () => {
        if (isCurrent()) {
          this.defaults.notifySnapshotChanged();
        }
      };

      activation = Effect.runPromise(
        target.activate(
          Effect.gen({ self: this }, function* scopeNavigatorDefaultsCompatibility() {
            const parent = yield* Effect.scope;
            const scope = yield* Scope.fork(parent, 'sequential');

            return yield* Effect.gen({ self: this }, function* activateNavigatorDefaultsCompatibility() {
              if (!isCurrent()) {
                return;
              }

              yield* Effect.acquireRelease(
                Effect.sync(() => target.registry.subscribe(state.snapshot, accept)),
                unsubscribe => Effect.sync(unsubscribe),
              );

              yield* Effect.acquireRelease(
                Effect.sync(() => {
                  try {
                    this.serverConfigResource.onDataOutdated.addHandler(outdated);
                  } catch (cause) {
                    this.serverConfigResource.onDataOutdated.removeHandler(outdated);
                    throw cause;
                  }
                }),
                () => Effect.sync(() => this.serverConfigResource.onDataOutdated.removeHandler(outdated)),
              );

              yield* Effect.acquireRelease(
                Effect.sync(() => {
                  try {
                    this.serverConfigResource.onDataUpdate.addHandler(updated);
                  } catch (cause) {
                    this.serverConfigResource.onDataUpdate.removeHandler(updated);
                    throw cause;
                  }
                }),
                () => Effect.sync(() => this.serverConfigResource.onDataUpdate.removeHandler(updated)),
              );

              accept();
            }).pipe(
              Scope.provide(scope),
              Effect.onError(cause => Scope.close(scope, Exit.failCause(cause))),
            );
          }),
        ),
      );

      void activation.catch(cause => {
        if (isCurrent()) {
          this.defaults.failActivation(target, cause);
        }
      });
    };

    this.unsubscribe = application.registry.subscribe(application.session, acceptSession);

    try {
      acceptSession(application.registry.get(application.session));
    } catch (cause) {
      this.unsubscribe();
      this.unsubscribe = undefined;
      throw cause;
    }

    return activation;
  }

  protected override dispose(): void {
    this.active = false;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.defaults.resetObservation();
  }
}
