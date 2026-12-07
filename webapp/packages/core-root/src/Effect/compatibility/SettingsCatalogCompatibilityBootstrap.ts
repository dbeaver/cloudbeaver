/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SettingsManagerService } from '@cloudbeaver/core-settings';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect, Exit, HashMap, Option, Scope } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';
import { reaction, runInAction } from 'mobx';

import { SessionDataResource } from '../../SessionDataResource.js';
import { ServerSettingsManagerService } from '../../Settings/ServerSettingsManagerService.js';
import { ServerDefaultSettingsService } from '../../Settings/ServerDefaultSettingsService.js';
import { SettingsTransformationService } from '../../Settings/SettingsTransformationService.js';
import { serverSettingsCatalogState } from '../state/settingsCatalogBinding.js';
import type { SettingsCatalogView } from '../state/SettingsCatalogState.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import { EffectCompatibilityBootstrap } from './EffectCompatibilityBootstrap.js';
import { SettingsCatalogProjection } from './SettingsCatalogProjection.js';
import { SettingsCatalogProjectionSuperseded } from './errors/SettingsCatalogProjectionSuperseded.js';

@injectable(() => [
  EffectCompatibilityBootstrap,
  ServerSettingsManagerService,
  ServerDefaultSettingsService,
  SettingsTransformationService,
  SettingsManagerService,
  SessionDataResource,
])
export class SettingsCatalogCompatibilityBootstrap extends Bootstrap {
  private unsubscribe?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly serverManager: ServerSettingsManagerService,
    private readonly defaults: ServerDefaultSettingsService,
    private readonly transformations: SettingsTransformationService,
    private readonly manager: SettingsManagerService,
    private readonly sessionData: SessionDataResource,
  ) {
    super();
  }

  override load(): Promise<void> {
    const application = this.runtime.application;
    let activation = Promise.resolve();
    const acceptSession = (result: AsyncResult.AsyncResult<EffectSession, unknown>) => {
      runInAction(() => {
        this.serverManager.acceptPresentation([]);
        this.defaults.acceptDefaults(HashMap.empty(), []);
      });

      if (result._tag !== 'Success') {
        return;
      }

      const target = result.value;
      const state = target.registry.get(serverSettingsCatalogState);

      if (!state) {
        throw new Error('Settings catalog bindings are not initialized');
      }

      const isCurrent = () =>
        target.active && !application.isDisposed && application.current === target && target.registry.get(serverSettingsCatalogState) === state;

      const projection = new SettingsCatalogProjection(this.transformations);
      const sync = <A, E>(effect: Effect.Effect<A, E, AtomRegistry.AtomRegistry>) =>
        Effect.runSync(Effect.provideService(effect, AtomRegistry.AtomRegistry, target.registry));

      activation = Effect.runPromise(
        target.activate(
          Effect.gen({ self: this }, function* scopeSettingsCatalogActivation() {
            const parent = yield* Effect.scope;
            const scope = yield* Scope.fork(parent, 'sequential');

            return yield* Effect.gen({ self: this }, function* activateSettingsCatalogCompatibility() {
              if (!isCurrent()) {
                return;
              }

              yield* Effect.addFinalizer(() => Effect.sync(() => projection.dispose()));
              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  if (isCurrent()) {
                    this.defaults.acceptDefaults(HashMap.empty(), []);
                  }
                }),
              );

              yield* Effect.addFinalizer(() =>
                Effect.sync(() => {
                  if (isCurrent()) {
                    this.serverManager.acceptPresentation([]);
                  }
                }),
              );

              const inputs = {
                isCurrent,
                contributionRevision: () => this.transformations.contributionRevision,
                project: (catalog: Parameters<SettingsCatalogProjection['project']>[0]) => projection.project(catalog),
                admit: Effect.gen({ self: this }, function* admitSettingsCatalog() {
                  if (!isCurrent()) {
                    return yield* new SettingsCatalogProjectionSuperseded({ incarnation: target.incarnation });
                  }

                  yield* Effect.tryPromise({
                    try: () => this.sessionData.load(),
                    catch: cause => (cause instanceof Error ? cause : new Error(String(cause))),
                  });

                  if (!isCurrent()) {
                    return yield* new SettingsCatalogProjectionSuperseded({ incarnation: target.incarnation });
                  }
                }),
              };

              yield* Effect.acquireRelease(
                Effect.sync(() => target.registry.set(state.inputs, inputs)),
                () =>
                  Effect.sync(() => {
                    if (target.registry.get(state.inputs) === inputs) {
                      target.registry.set(state.inputs, null);
                    }
                  }),
              );

              let previousView: unknown;
              const acceptView = (result: AsyncResult.AsyncResult<SettingsCatalogView, unknown>) => {
                if (!isCurrent()) {
                  return;
                }

                const view = Option.getOrNull(AsyncResult.value(result));

                if (view !== previousView) {
                  previousView = view;
                  runInAction(() => {
                    if (!view) {
                      projection.dispose();
                    }

                    this.serverManager.acceptPresentation(view?.descriptors ?? []);
                    this.defaults.acceptDefaults(view?.defaults ?? HashMap.empty(), view?.defaultKeys ?? []);
                  });
                }
              };

              yield* Effect.acquireRelease(
                Effect.sync(() => target.registry.subscribe(state.presentation, acceptView)),
                unsubscribe => Effect.sync(unsubscribe),
              );

              acceptView(target.registry.get(state.presentation));
              yield* Effect.acquireRelease(
                Effect.sync(() =>
                  reaction(
                    () =>
                      this.manager.activeSettings.map(setting => ({
                        ...setting,
                        access: { scope: [...setting.access.scope] },
                        options: setting.options?.map(option => ({ ...option })),
                      })),
                    definitions => {
                      if (isCurrent()) {
                        Atom.batch(() => {
                          target.registry.set(state.definitionFailure, Option.none());
                          target.registry.set(state.definitions, Object.freeze(definitions));
                        });
                      }
                    },
                    {
                      fireImmediately: true,
                      onError: error => {
                        if (isCurrent()) {
                          target.registry.set(state.definitionFailure, Option.some(error));
                        }
                      },
                    },
                  ),
                ),
                unsubscribe => Effect.sync(unsubscribe),
              );

              const contributionsChanged = () => {
                if (isCurrent()) {
                  sync(state.rederive);
                }
              };

              const invalidated = () => {
                if (isCurrent()) {
                  sync(state.invalidate);
                }
              };

              yield* Effect.acquireRelease(
                Effect.sync(() => {
                  try {
                    this.transformations.onChange.addHandler(contributionsChanged);
                  } catch (cause) {
                    this.transformations.onChange.removeHandler(contributionsChanged);
                    throw cause;
                  }
                }),
                () => Effect.sync(() => this.transformations.onChange.removeHandler(contributionsChanged)),
              );

              yield* Effect.acquireRelease(
                Effect.sync(() => {
                  try {
                    this.sessionData.onDataOutdated.addHandler(invalidated);
                  } catch (cause) {
                    this.sessionData.onDataOutdated.removeHandler(invalidated);
                    throw cause;
                  }
                }),
                () => Effect.sync(() => this.sessionData.onDataOutdated.removeHandler(invalidated)),
              );

              sync(state.rederive);
            }).pipe(
              Scope.provide(scope),
              Effect.onError(cause => Scope.close(scope, Exit.failCause(cause))),
            );
          }),
        ),
      );

      void activation.catch(error => {
        if (!isCurrent()) {
          return;
        }

        const failure = new LoadingError(() => this.runtime.requestReset(), 'Application is unable to load resource', { cause: error });
        Atom.batch(() => {
          target.registry.set(state.presentation, AsyncResult.failure(Cause.fail(failure)));
          target.registry.set(state.definitions, []);
          target.registry.set(state.definitionFailure, Option.some(failure));
        });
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
    this.unsubscribe?.();
    this.serverManager.acceptPresentation([]);
    this.defaults.acceptDefaults(HashMap.empty(), []);
  }
}
