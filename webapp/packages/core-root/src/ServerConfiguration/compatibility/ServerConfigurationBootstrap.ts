/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { Effect } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import { DataSynchronizationQueue } from '../../DataSynchronization/DataSynchronizationQueue.js';
import { DataSynchronizationService } from '../../DataSynchronization/DataSynchronizationService.js';
import { EffectCompatibilityBootstrap } from '../../Effect/compatibility/EffectCompatibilityBootstrap.js';
import { SessionEventSource, SessionEventTopic } from '../../SessionEventSource.js';
import type { ConfigurationCommand } from '../state/ConfigurationCommand.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';
import { ConfigurationSession } from './ConfigurationSession.js';

const configurationState = Effect.flatMap(Atom.get(serverConfigurationState), state =>
  state ? Effect.succeed(state) : Effect.die(new Error('Server configuration bindings are not initialized')),
);

@injectable(() => [SessionEventSource, EffectCompatibilityBootstrap, DataSynchronizationService])
export class ServerConfigurationBootstrap extends Bootstrap {
  private unsubscribe?: () => void;

  constructor(
    private readonly events: SessionEventSource,
    private readonly effectCompatibilityBootstrap: EffectCompatibilityBootstrap,
    private readonly dataSynchronizationService: DataSynchronizationService,
  ) {
    super();
  }

  override load(): void {
    const application = this.effectCompatibilityBootstrap.application;
    const events = this.events;
    const dataSynchronizationService = this.dataSynchronizationService;
    this.unsubscribe = application.registry.subscribe(
      application.session,
      result => {
        if (result._tag !== 'Success') {
          return;
        }

        const target = result.value;
        const activation = Effect.gen(function* activateConfigurationEvents() {
          const state = yield* configurationState;
          let active = true;
          const queue = new DataSynchronizationQueue(accepted => {
            if (active && accepted && target.active && !application.isDisposed && application.current === target) {
              Effect.runSync(Effect.provideService(state.invalidate, AtomRegistry.AtomRegistry, target.registry));
            }
          });

          yield* Effect.acquireRelease(
            Effect.sync(() =>
              events.multiplex(SessionEventTopic.CbConfig).subscribe(() => {
                queue.add(dataSynchronizationService.requestSynchronization('server-config', 'Server Configuration'));
              }),
            ),
            subscription =>
              Effect.sync(() => {
                active = false;
                subscription.unsubscribe();
              }),
          );
        });

        void Effect.runPromise(target.activate(activation)).catch(error => {
          if (target.active) {
            console.error(error);
          }
        });
      },
      { immediate: true },
    );
  }

  readSnapshot(signal?: AbortSignal) {
    return this.effectCompatibilityBootstrap.runPromise(
      Effect.flatMap(configurationState, state => state.readSnapshot),
      signal,
    );
  }

  refreshSnapshot(signal?: AbortSignal) {
    return this.effectCompatibilityBootstrap.runPromise(
      Effect.flatMap(configurationState, state => state.refreshSnapshot),
      signal,
    );
  }

  readFresh(signal?: AbortSignal) {
    return this.effectCompatibilityBootstrap.runPromise(
      Effect.flatMap(configurationState, state => state.readFresh),
      signal,
    );
  }

  execute(command: ConfigurationCommand, signal?: AbortSignal) {
    return this.effectCompatibilityBootstrap.runPromise(
      Effect.flatMap(configurationState, state => state.execute(command)),
      signal,
    );
  }

  capture(): ConfigurationSession {
    const application = this.effectCompatibilityBootstrap.application;
    const target = application.current;
    const state = target?.active && !application.isDisposed ? target.registry.get(serverConfigurationState) : null;

    if (!target || !state) {
      throw new Error('Configuration session is not initialized');
    }

    return new ConfigurationSession(application, target, state);
  }

  protected override dispose(): void {
    this.unsubscribe?.();
  }
}
