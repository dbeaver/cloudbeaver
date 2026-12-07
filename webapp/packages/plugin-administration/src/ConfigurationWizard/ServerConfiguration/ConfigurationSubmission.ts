/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConfigurationSession } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/ConfigurationSession.js';
import { ConfigurationSynchronizationFailed } from '@cloudbeaver/core-root/ServerConfiguration/compatibility/errors/ConfigurationSynchronizationFailed.js';
import { NavigatorDefaultsSynchronizationFailed } from '@cloudbeaver/core-root/Effect/compatibility/errors/NavigatorDefaultsSynchronizationFailed.js';
import type { ConfigurationCommand } from '@cloudbeaver/core-root/ServerConfiguration/state/ConfigurationCommand.js';
import type { ConfigurationWriteProgress } from '@cloudbeaver/core-root/ServerConfiguration/state/ConfigurationWriteAttempt.js';
import { isObjectsEqual } from '@cloudbeaver/core-utils';
import { Data, Effect, Semaphore, Stream } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';

import type { IServerConfigurationFormPartState } from './IServerConfigurationFormPartState.js';

export class ConfigurationSubmissionUncertain extends Data.TaggedError('ConfigurationSubmissionUncertain')<{
  readonly step: 'Navigator' | 'Configuration';
}> {
  override get message(): string {
    return 'The previous configuration write has an uncertain outcome and cannot be resubmitted automatically';
  }
}

export class ConfigurationSubmission {
  private readonly prepared: IServerConfigurationFormPartState;
  private readonly command: ConfigurationCommand;
  private readonly navigator: ReturnType<ConfigurationSession['prepareNavigator']> | null;
  private readonly configuration: ReturnType<ConfigurationSession['prepare']>;
  private readonly lane = Semaphore.makeUnsafe(1);
  readonly status = Atom.make(get => ({
    navigator: this.navigator ? get(this.navigator.attempt.status) : null,
    configuration: get(this.configuration.attempt.status),
  }));

  constructor(
    private readonly session: ConfigurationSession,
    draft: IServerConfigurationFormPartState,
    command: ConfigurationCommand,
    navigatorChanged: boolean,
    private readonly assertActive: () => void,
    retainedNavigator?: ReturnType<ConfigurationSession['prepareNavigator']> | null,
  ) {
    this.prepared = structuredClone(draft);
    this.command = structuredClone(command);
    const formAdmission = Effect.sync(this.assertActive);
    this.navigator = retainedNavigator ?? (navigatorChanged ? session.prepareNavigator(this.prepared.navigatorConfig, formAdmission) : null);
    this.configuration = session.prepare(this.command, (this.navigator?.admission ?? Effect.void).pipe(Effect.andThen(formAdmission)));
  }

  get completed(): boolean {
    return (!this.navigator || this.navigator.attempt.receipt._tag === 'Synchronized') && this.configuration.attempt.receipt._tag === 'Synchronized';
  }

  get submittedDraft(): IServerConfigurationFormPartState {
    return structuredClone(this.prepared);
  }

  get progress(): { readonly navigator: ConfigurationWriteProgress | null; readonly configuration: ConfigurationWriteProgress } {
    return { navigator: this.navigator?.attempt.receipt ?? null, configuration: this.configuration.attempt.receipt };
  }

  get navigatorAcknowledged(): boolean {
    return this.navigator?.attempt.acknowledged ?? false;
  }

  get configurationAcknowledged(): boolean {
    return this.configuration.attempt.acknowledged;
  }

  get definitivelyRejected(): boolean {
    return this.navigator?.attempt.receipt._tag === 'Rejected' || this.configuration.attempt.receipt._tag === 'Rejected';
  }

  get configurationReplaceable(): boolean {
    const progress = this.configuration.attempt.receipt;
    return progress._tag === 'Prepared' || progress._tag === 'Rejected';
  }

  get navigatorSynchronizationRequired(): boolean {
    return this.navigator?.attempt.receipt._tag === 'RefreshFailed';
  }

  get hasUnresolvedReceipt(): boolean {
    return [this.navigator?.attempt.receipt._tag, this.configuration.attempt.receipt._tag].some(
      tag => tag === 'RequestEntered' || tag === 'Acknowledged' || tag === 'Uncertain' || tag === 'RefreshFailed',
    );
  }

  awaitEnteredWrites(registry: AtomRegistry.AtomRegistry): Effect.Effect<void> {
    return Effect.suspend(() =>
      hasEnteredWrite(this.progress)
        ? AtomRegistry.toStream(registry, this.status).pipe(
            Stream.filter(progress => !hasEnteredWrite(progress)),
            Stream.runHead,
            Effect.asVoid,
          )
        : Effect.void,
    );
  }

  get synchronizeNavigator() {
    return this.lane.withPermit(
      Effect.gen({ self: this }, function* synchronizeRetainedNavigator() {
        yield* Effect.sync(this.assertActive);

        if (!this.navigator || this.navigator.attempt.receipt._tag === 'Synchronized') {
          return;
        }

        if (!this.navigator.attempt.acknowledged) {
          return yield* Effect.fail(new Error('Navigator write has no acknowledged receipt'));
        }

        const result = yield* this.navigator.synchronizeEffect;

        if (result._tag === 'RefreshFailed') {
          return yield* new NavigatorDefaultsSynchronizationFailed({ cause: result.error });
        }

        yield* Effect.sync(this.assertActive);
      }),
    );
  }

  reprepare(draft: IServerConfigurationFormPartState, command: ConfigurationCommand, navigatorChanged: boolean): ConfigurationSubmission {
    this.assertActive();

    if (!this.configurationReplaceable) {
      throw new Error('An entered configuration write cannot be replaced');
    }

    let retained = this.navigator;

    if (retained?.attempt.receipt._tag === 'Rejected' || retained?.attempt.receipt._tag === 'Prepared') {
      retained = null;
    }

    if (retained && !isObjectsEqual(this.prepared.navigatorConfig, draft.navigatorConfig)) {
      if (retained.attempt.receipt._tag !== 'Synchronized') {
        throw new Error('Pending navigator synchronization must be resolved before replacing its intent');
      }

      retained = null;
    }

    return new ConfigurationSubmission(this.session, draft, command, navigatorChanged, this.assertActive, retained);
  }

  matches(draft: IServerConfigurationFormPartState, command: ConfigurationCommand): boolean {
    return isObjectsEqual(this.prepared, draft) && isObjectsEqual(this.command, command);
  }

  get execute() {
    return this.lane.withPermit(
      Effect.gen({ self: this }, function* submitPreparedConfiguration() {
        yield* Effect.sync(this.assertActive);

        if (this.navigator) {
          const progress = this.navigator.attempt.receipt;

          if (progress._tag === 'Uncertain') {
            return yield* new ConfigurationSubmissionUncertain({ step: 'Navigator' });
          }

          if (progress._tag !== 'Synchronized') {
            const handle = this.navigator;
            const synchronized = yield* progress._tag === 'RefreshFailed' ? handle.synchronizeEffect : handle.executeEffect;

            if (synchronized._tag === 'RefreshFailed') {
              return yield* new NavigatorDefaultsSynchronizationFailed({ cause: synchronized.error });
            }
          }
        }

        yield* Effect.sync(this.assertActive);
        const progress = this.configuration.attempt.receipt;

        if (progress._tag === 'Uncertain') {
          return yield* new ConfigurationSubmissionUncertain({ step: 'Configuration' });
        }

        if (progress._tag !== 'Synchronized') {
          const handle = this.configuration;
          const synchronized = yield* progress._tag === 'RefreshFailed' ? handle.synchronizeEffect : handle.executeEffect;

          if (synchronized._tag === 'RefreshFailed') {
            return yield* new ConfigurationSynchronizationFailed({ cause: synchronized.error });
          }
        }

        yield* Effect.sync(this.assertActive);
      }),
    );
  }
}

function hasEnteredWrite(progress: ConfigurationSubmission['progress']): boolean {
  return progress.navigator?._tag === 'RequestEntered' || progress.configuration._tag === 'RequestEntered';
}
