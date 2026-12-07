/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { activeUserMetadataRevision } from '@cloudbeaver/core-authentication/Effect/state/activeUserState.js';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { serverSessionState, WorkspaceConfigEventHandler } from '@cloudbeaver/core-root';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import { CbServerEventId } from '@cloudbeaver/core-sdk';
import { Effect, HashMap } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import { driverCatalogAdmission } from '../state/driverCatalogAdmission.js';
import { driverCatalogState } from '../state/driverCatalogState.js';
import { driverCatalogPresentation } from './driverCatalogPresentation.js';
import { DriverCatalogBootstrap } from './DriverCatalogBootstrap.js';
import { DriverCatalogCompatibilityError } from './errors/DriverCatalogCompatibilityError.js';

@injectable(() => [EffectCompatibilityBootstrap, DriverCatalogBootstrap, UserInfoResource, WorkspaceConfigEventHandler])
export class DriverCatalogAdmissionBootstrap extends Bootstrap {
  private unsubscribe?: () => void;

  constructor(
    private readonly runtime: EffectCompatibilityBootstrap,
    private readonly catalog: DriverCatalogBootstrap,
    private readonly userInfoResource: UserInfoResource,
    private readonly events: WorkspaceConfigEventHandler,
  ) {
    super();
  }

  override load(): Promise<void> {
    const application = this.runtime.application;
    let activation = Promise.resolve();
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        this.catalog.reportQueryChange();

        if (result._tag !== 'Success') {
          return;
        }

        const target = result.value;
        const state = target.registry.get(driverCatalogState);
        const configuration = target.registry.get(serverConfigurationState);
        const serverSession = target.registry.get(serverSessionState);

        if (!state || !configuration || !serverSession) {
          throw new DriverCatalogCompatibilityError({ incarnation: target.incarnation, reason: 'MissingBindings' });
        }

        const isCurrent = () =>
          target.active && !application.isDisposed && application.current === target && target.registry.get(driverCatalogState) === state;

        const catalog = this.catalog;
        const events = this.events;
        const inputs = driverCatalogAdmission(target, this.userInfoResource, isCurrent);
        const retain = (acquire: () => () => void) => Effect.acquireRelease(Effect.sync(acquire), release => Effect.sync(release));

        const invalidate = () => {
          if (isCurrent()) {
            Effect.runSync(Effect.provideService(state.invalidateCatalog, AtomRegistry.AtomRegistry, target.registry));
          }
        };

        activation = Effect.runPromise(
          target.activate(
            Effect.gen(function* activateDriverCatalogAdmission() {
              if (!isCurrent()) {
                return yield* Effect.interrupt;
              }

              yield* retain(() => target.registry.subscribe(activeUserMetadataRevision, invalidate));
              yield* retain(() => target.registry.subscribe(configuration.revision, invalidate));
              yield* retain(() => target.registry.subscribe(serverSession.permissions.revision, invalidate));
              yield* retain(() => events.onEvent(CbServerEventId.CbWorkspaceConfigChanged, invalidate));
              yield* retain(() => events.acquireDemand());
              yield* retain(() =>
                target.registry.subscribe(
                  state.snapshot,
                  snapshot => {
                    if (isCurrent()) {
                      const presentation = target.registry.get(driverCatalogPresentation);
                      const drivers = new Map([...presentation.drivers].filter(([id]) => HashMap.has(snapshot.drivers, id)));

                      if (presentation.clearEpoch !== snapshot.clearEpoch || drivers.size !== presentation.drivers.size) {
                        target.registry.set(driverCatalogPresentation, {
                          clearEpoch: snapshot.clearEpoch,
                          drivers: presentation.clearEpoch === snapshot.clearEpoch ? drivers : new Map(),
                        });
                      }

                      catalog.reportQueryChange();
                    }
                  },
                  { immediate: true },
                ),
              );

              yield* Effect.acquireRelease(Atom.set(state.inputs, inputs), () =>
                Atom.update(state.inputs, current => (current === inputs ? null : current)),
              );
            }),
          ),
        );

        void activation.catch(error => {
          if (isCurrent()) {
            console.error(error);
          }
        });
      },
      { immediate: true },
    );

    return activation;
  }

  protected override dispose(): void {
    this.unsubscribe?.();
    this.catalog.reportQueryChange();
  }
}
