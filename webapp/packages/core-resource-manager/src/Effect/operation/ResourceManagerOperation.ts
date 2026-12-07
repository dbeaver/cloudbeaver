/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data, Deferred, Effect, Exit, Semaphore } from 'effect';

import type { ResourceManager, ResourceManagerCommand, ResourceManagerWriteEvidence } from '../domain/ResourceManager.js';
import type { ResourceManagerPublication } from '../domain/ResourceManagerPublication.js';

export type ResourceManagerReceipt = {
  readonly command: ResourceManagerCommand['_tag'];
  readonly incarnation: string;
  readonly _tag: 'Prepared' | 'Entered' | 'DefinitelyRejected' | 'Uncertain' | 'Acknowledged' | 'AcknowledgedSyncFailed' | 'Synchronized';
  readonly entered: readonly number[];
  readonly acknowledged: readonly { readonly index: number; readonly property: string | null; readonly value: unknown }[];
  readonly remaining: readonly { readonly index: number; readonly property: string | null }[];
  readonly unconfirmed: readonly { readonly index: number; readonly value: unknown }[];
  readonly skipped: readonly { readonly index: number; readonly property: string }[];
  readonly rejected: number | null;
  readonly synchronization: 'Pending' | 'Failed' | ResourceManagerSynchronization;
  readonly cause?: unknown;
};

export type ResourceManagerSynchronization = 'Synchronized' | 'Reconciled';

type ResourceManagerExecution = {
  readonly dispatch: Effect.Effect<void, unknown>;
  readonly selectProperties: (properties: Record<string, unknown> | null) => void;
};

export class ResourceManagerOperationFailed extends Data.TaggedError('ResourceManagerOperationFailed')<{
  readonly operation: ResourceManagerOperation;
  readonly cause: unknown;
}> {}

export class ResourceManagerOperation {
  private readonly command: ResourceManagerCommand;
  private progress: ResourceManagerReceipt;
  private started = false;
  private readonly completed = Deferred.makeUnsafe<void, unknown>();
  private readonly synchronization = Semaphore.makeUnsafe(1);
  private readonly skipped = new Set<number>();
  private propertiesSelected = false;

  constructor(
    command: ResourceManagerCommand,
    private readonly service: ResourceManager['Service'],
    private readonly origin: ResourceManagerPublication,
    private readonly perform: (execution: ResourceManagerExecution, signal: AbortSignal) => Promise<void>,
    private readonly refresh: (signal: AbortSignal) => Promise<ResourceManagerSynchronization>,
    private readonly own: <A, E>(effect: Effect.Effect<A, E>) => Effect.Effect<A, E>,
    private readonly onAcknowledged?: () => void,
  ) {
    this.command = structuredClone(command);
    this.progress = Object.freeze({
      command: this.command._tag,
      incarnation: origin.incarnation,
      _tag: 'Prepared',
      entered: Object.freeze([]),
      acknowledged: Object.freeze([]),
      unconfirmed: Object.freeze([]),
      skipped: Object.freeze([]),
      remaining: Object.freeze(
        this.command._tag === 'Properties'
          ? this.command.input.map((input, index) => Object.freeze({ index, property: input.name }))
          : [Object.freeze({ index: 0, property: null })],
      ),
      rejected: null,
      synchronization: 'Pending',
    });
  }

  get receipt(): ResourceManagerReceipt {
    return this.progress;
  }

  private readonly evidence: ResourceManagerWriteEvidence = {
    enter: index => {
      this.progress = Object.freeze({ ...this.progress, _tag: 'Entered', entered: Object.freeze([...this.progress.entered, index]) });
    },
    acknowledge: (index, value) => {
      const property = this.command._tag === 'Properties' ? this.command.input[index]!.name : null;
      this.progress = Object.freeze({
        ...this.progress,
        _tag: 'Acknowledged',
        acknowledged: Object.freeze([...this.progress.acknowledged, Object.freeze({ index, property, value })]),
        remaining: Object.freeze(this.progress.remaining.filter(entry => entry.index !== index)),
      });
    },
    reject: index => {
      this.progress = Object.freeze({ ...this.progress, _tag: 'DefinitelyRejected', rejected: index });
    },
    unconfirm: (index, value) => {
      this.progress = Object.freeze({
        ...this.progress,
        unconfirmed: Object.freeze([...this.progress.unconfirmed, Object.freeze({ index, value })]),
      });
    },
    shouldWrite: index => !this.skipped.has(index),
  };

  private readonly selectProperties = (properties: Record<string, unknown> | null): void => {
    if (this.command._tag !== 'Properties' || this.propertiesSelected) {
      throw new TypeError('Resource manager property inputs are already selected');
    }

    this.origin.assertCurrent();
    this.propertiesSelected = true;

    if (properties !== null) {
      for (const [index, input] of this.command.input.entries()) {
        if (properties[input.name] === input.value || (input.value === null && !(input.name in properties))) {
          this.skipped.add(index);
        }
      }
    }

    this.progress = Object.freeze({
      ...this.progress,
      skipped: Object.freeze(
        this.command.input.flatMap((input, index) => (this.skipped.has(index) ? [Object.freeze({ index, property: input.name })] : [])),
      ),
      remaining: Object.freeze(this.progress.remaining.filter(entry => !this.skipped.has(entry.index))),
    });
  };

  get execute(): Effect.Effect<void, unknown> {
    return Effect.uninterruptibleMask(restore =>
      Effect.suspend(() => {
        if (this.started) {
          return restore(Deferred.await(this.completed));
        }

        this.started = true;

        return Effect.gen({ self: this }, function* settleResourceManagerOperation() {
          const result = yield* Effect.exit(
            restore(
              this.own(
                resourceManagerTask(signal =>
                  this.perform(
                    {
                      dispatch: this.service.write(this.command, this.origin, this.evidence, this.onAcknowledged),
                      selectProperties: this.selectProperties,
                    },
                    signal,
                  ),
                ),
              ).pipe(Effect.tap(() => Effect.sync(this.origin.assertCurrent))),
            ),
          );

          if (Exit.isSuccess(result)) {
            this.progress = Object.freeze({ ...this.progress, _tag: 'Synchronized', synchronization: 'Synchronized' });
          } else {
            const count = this.command._tag === 'Properties' ? this.command.input.length - this.skipped.size : 1;
            const acknowledged = count > 0 && this.progress.acknowledged.length === count;
            const uncertain = this.progress.entered.some(
              index => index !== this.progress.rejected && !this.progress.acknowledged.some(entry => entry.index === index),
            );

            let tag: ResourceManagerReceipt['_tag'] = 'DefinitelyRejected';

            if (acknowledged) {
              tag = 'AcknowledgedSyncFailed';
            } else if (uncertain) {
              tag = 'Uncertain';
            }

            this.progress = Object.freeze({
              ...this.progress,
              _tag: tag,
              cause: result.cause,
              synchronization: 'Failed',
            });
          }

          yield* Deferred.done(this.completed, result);

          return yield* result;
        });
      }),
    );
  }

  get synchronize(): Effect.Effect<ResourceManagerSynchronization, unknown> {
    return this.own(
      Effect.gen({ self: this }, function* synchronizeResourceManagerOperation() {
        if (!this.started) {
          return yield* Effect.fail(new Error('Resource manager operation has not started'));
        }

        yield* Effect.exit(Deferred.await(this.completed));

        if (this.progress.acknowledged.length === 0 && this.progress._tag !== 'Uncertain') {
          return yield* Effect.fail(new Error('Resource manager operation has no observed or uncertain write to synchronize'));
        }

        return yield* this.synchronization.withPermit(
          Effect.uninterruptibleMask(restore =>
            Effect.gen({ self: this }, function* settleResourceManagerSynchronization() {
              const result = yield* Effect.exit(
                restore(resourceManagerTask(signal => this.refresh(signal)).pipe(Effect.tap(() => Effect.sync(this.origin.assertCurrent)))),
              );

              const count = this.command._tag === 'Properties' ? this.command.input.length - this.skipped.size : 1;
              const acknowledged = count > 0 && this.progress.acknowledged.length === count;
              let tag = this.progress._tag;

              if (acknowledged) {
                tag = Exit.isSuccess(result) ? 'Synchronized' : 'AcknowledgedSyncFailed';
              }

              let progress: ResourceManagerReceipt = {
                ...this.progress,
                _tag: tag,
                synchronization: Exit.isSuccess(result) ? result.value : 'Failed',
              };

              if (Exit.isFailure(result)) {
                progress = { ...progress, cause: result.cause };
              }

              this.progress = Object.freeze(progress);

              return yield* result;
            }),
          ),
        );
      }),
    );
  }
}

export function resourceManagerTask<A>(task: (signal: AbortSignal) => Promise<A>): Effect.Effect<A, unknown> {
  return Effect.callback<A, unknown>((resume, signal) => {
    const settled = Promise.resolve().then(() => task(signal));
    settled.then(
      value => resume(Effect.succeed(value)),
      error => resume(Effect.fail(error)),
    );

    return Effect.promise(() =>
      settled.then(
        () => undefined,
        () => undefined,
      ),
    );
  });
}
