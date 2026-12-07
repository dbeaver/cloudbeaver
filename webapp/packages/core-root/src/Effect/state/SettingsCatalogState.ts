/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ISettingDescription } from '@cloudbeaver/core-settings';
import { getObjectPropertyDefaultValue } from '@cloudbeaver/core-sdk';
import { getProductSettings } from '@cloudbeaver/core-sdk/effect/root';
import { Cause, type Context, Effect, Exit, HashMap, Option, Schema, Semaphore } from 'effect';
import { Atom, AtomRegistry, AsyncResult } from 'effect/reactivity';

import type { ServerSettingsCatalog } from '../domain/ServerSettingsCatalog.js';
import type { EffectSessionWork } from '../lifecycle/createScopedWork.js';

export type SettingsCatalogValue = getProductSettings.Result['settings'];
type CatalogFailure = Effect.Error<ReturnType<Context.Service.Shape<typeof ServerSettingsCatalog>['readFresh']>> | Error;

export type SettingsCatalogInputs = {
  readonly isCurrent: () => boolean;
  readonly admit: Effect.Effect<void, Error>;
  readonly contributionRevision: () => number;
  readonly project: (catalog: SettingsCatalogValue) => SettingsCatalogPreparedProjection;
};

export type SettingsCatalogPreparedProjection = {
  readonly descriptors: readonly ISettingDescription<any>[];
  readonly accept: () => void;
  readonly discard: () => void;
};

export type SettingsCatalogView = {
  readonly catalogRevision: number;
  readonly contributionRevision: number;
  readonly descriptors: readonly ISettingDescription<any>[];
  readonly defaults: HashMap.HashMap<string, unknown>;
  readonly defaultKeys: readonly string[];
};

interface CatalogCache {
  readonly result: AsyncResult.AsyncResult<SettingsCatalogValue, CatalogFailure>;
  readonly epoch: number;
  readonly revision: number;
  readonly acceptedRevision: number;
  readonly settledRevision: number;
}

export class ServerSettingsCatalogState {
  private readonly cache = Atom.make<CatalogCache>({
    result: AsyncResult.initial(),
    epoch: 0,
    revision: 0,
    acceptedRevision: 0,
    settledRevision: -1,
  }).pipe(Atom.keepAlive);
  private readonly lane = Semaphore.makeUnsafe(1);
  private active = true;
  private completed = 0;
  private deriving = false;
  private deriveAgain = false;
  readonly inputs = Atom.make<SettingsCatalogInputs | null>(null).pipe(Atom.keepAlive);
  readonly definitions = Atom.make<readonly ISettingDescription<any>[]>([]).pipe(Atom.keepAlive);
  readonly definitionFailure = Atom.make(Option.none<unknown>()).pipe(Atom.keepAlive);
  readonly presentation = Atom.make<AsyncResult.AsyncResult<SettingsCatalogView, unknown>>(AsyncResult.initial()).pipe(Atom.keepAlive);
  readonly snapshot = Atom.make(get => {
    const current = get(this.cache);
    return { ...current, value: Option.getOrNull(AsyncResult.value(current.result)), needsRefresh: current.settledRevision !== current.revision };
  });

  constructor(
    private readonly service: Context.Service.Shape<typeof ServerSettingsCatalog>,
    private readonly work: EffectSessionWork,
  ) {}

  get invalidate() {
    return Atom.update(this.cache, current => (this.active ? { ...current, revision: current.revision + 1 } : current));
  }

  get clear() {
    return Effect.flatMap(AtomRegistry.AtomRegistry, registry =>
      Effect.sync(() =>
        Atom.batch(() => {
          const current = registry.get(this.cache);
          registry.set(this.cache, {
            result: AsyncResult.initial(),
            epoch: current.epoch + 1,
            revision: current.revision + 1,
            acceptedRevision: current.acceptedRevision + 1,
            settledRevision: -1,
          });

          registry.set(this.presentation, AsyncResult.initial());
        }),
      ),
    );
  }

  get rederive() {
    return Effect.flatMap(AtomRegistry.AtomRegistry, registry =>
      Effect.sync(() => {
        if (this.deriving) {
          this.deriveAgain = true;
          return;
        }

        this.deriving = true;

        try {
          do {
            this.deriveAgain = false;
            const current = registry.get(this.cache);
            const catalog = Option.getOrUndefined(AsyncResult.value(current.result));
            const input = registry.get(this.inputs);

            if (!this.active || !catalog || !input || !input.isCurrent()) {
              return;
            }

            const contributionRevision = input.contributionRevision();
            const previous = Option.getOrUndefined(AsyncResult.value(registry.get(this.presentation)));
            let projection: SettingsCatalogPreparedProjection | undefined;
            const view = Effect.runSyncExit(
              Effect.try({
                try: (): SettingsCatalogView => {
                  let defaults = previous?.catalogRevision === current.acceptedRevision ? previous.defaults : HashMap.empty<string, unknown>();
                  const defaultKeys = previous?.catalogRevision === current.acceptedRevision ? [...previous.defaultKeys] : [];

                  if (previous?.catalogRevision !== current.acceptedRevision) {
                    for (const property of catalog.settings) {
                      if (!property.id) {
                        continue;
                      }

                      const value: unknown = getObjectPropertyDefaultValue(property);

                      if (value !== null && value !== undefined) {
                        if (!HashMap.has(defaults, property.id)) {
                          defaultKeys.push(property.id);
                        }

                        defaults = HashMap.set(defaults, property.id, value);
                      }
                    }
                  }

                  projection = input.project(catalog);

                  return Object.freeze({
                    catalogRevision: current.acceptedRevision,
                    contributionRevision,
                    descriptors: Object.freeze([...projection.descriptors]),
                    defaults,
                    defaultKeys: Object.freeze(defaultKeys),
                  });
                },
                catch: cause => cause,
              }),
            );

            const latest = registry.get(this.cache);

            if (
              !this.active ||
              latest.epoch !== current.epoch ||
              latest.acceptedRevision !== current.acceptedRevision ||
              registry.get(this.inputs) !== input ||
              !input.isCurrent() ||
              input.contributionRevision() !== contributionRevision
            ) {
              projection?.discard();
              this.deriveAgain = this.active && input.isCurrent() && latest.epoch === current.epoch;
              continue;
            }

            if (Exit.isSuccess(view)) {
              projection?.accept();
            } else {
              projection?.discard();
            }

            registry.set(this.presentation, AsyncResult.fromExitWithPrevious(view, Option.some(registry.get(this.presentation))));
          } while (this.deriveAgain);
        } finally {
          this.deriving = false;
        }
      }),
    );
  }

  read(refresh = false, expectedEpoch?: number) {
    return this.work(
      Effect.gen({ self: this }, function* readSettingsCatalog() {
        const registry = yield* AtomRegistry.AtomRegistry;
        const initial = yield* Atom.get(this.cache);
        const epoch = expectedEpoch ?? initial.epoch;
        const requested = this.completed;

        if (!this.active || initial.epoch !== epoch) {
          return yield* Effect.interrupt;
        }

        return yield* this.lane.withPermit(
          Effect.gen({ self: this }, function* synchronizeSettingsCatalog() {
            while (true) {
              const current = yield* Atom.get(this.cache);

              if (!this.active || current.epoch !== epoch) {
                return yield* Effect.interrupt;
              }

              const input = yield* Atom.get(this.inputs);

              if (!input || !input.isCurrent()) {
                return yield* Effect.interrupt;
              }

              if ((!refresh || requested !== this.completed) && current.settledRevision === current.revision && !current.result.waiting) {
                if (current.result._tag === 'Failure') {
                  return yield* Effect.failCause(current.result.cause);
                }

                if (current.result._tag === 'Success') {
                  return;
                }
              }

              const pending = yield* Effect.sync(() =>
                registry.modify(this.cache, latest => {
                  if (
                    !this.active ||
                    !input.isCurrent() ||
                    registry.get(this.inputs) !== input ||
                    latest.epoch !== epoch ||
                    latest.revision !== current.revision
                  ) {
                    return [false, latest];
                  }

                  return [true, { ...latest, result: AsyncResult.waiting(latest.result) }];
                }),
              );

              if (!pending) {
                if (!this.active || !input.isCurrent() || registry.get(this.cache).epoch !== epoch) {
                  return yield* Effect.interrupt;
                }

                continue;
              }

              const admission = yield* Effect.exit(input.admit);
              const admitted = yield* Atom.get(this.cache);

              if (!this.active || !input.isCurrent() || admitted.epoch !== epoch || (yield* Atom.get(this.inputs)) !== input) {
                return yield* Effect.interrupt;
              }

              if (admitted.revision !== current.revision) {
                continue;
              }

              const result: Exit.Exit<SettingsCatalogValue, CatalogFailure> = Exit.isFailure(admission)
                ? Exit.failCause(admission.cause)
                : yield* Effect.exit(
                    this.service.readFresh().pipe(
                      Effect.flatMap(value =>
                        Effect.try({
                          try: () => ServerSettingsCatalogState.immutable(value),
                          catch: cause => new Error('Invalid settings catalog payload', { cause }),
                        }),
                      ),
                    ),
                  );

              if (Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)) {
                return yield* result;
              }

              const published = yield* Effect.sync(() =>
                registry.modify(this.cache, latest => {
                  if (
                    !this.active ||
                    !input.isCurrent() ||
                    registry.get(this.inputs) !== input ||
                    latest.epoch !== epoch ||
                    latest.revision !== current.revision
                  ) {
                    return [false, latest];
                  }

                  this.completed++;

                  return [
                    true,
                    {
                      ...latest,
                      result: AsyncResult.fromExitWithPrevious(result, Option.some(latest.result)),
                      acceptedRevision: latest.acceptedRevision + (Exit.isSuccess(result) ? 1 : 0),
                      settledRevision: latest.revision,
                    },
                  ];
                }),
              );

              if (!this.active || !input.isCurrent() || (yield* Atom.get(this.cache)).epoch !== epoch) {
                return yield* Effect.interrupt;
              }

              if (!published) {
                continue;
              }

              if (Exit.isFailure(result)) {
                return yield* result;
              }

              yield* this.rederive;

              return;
            }
          }).pipe(
            Effect.onInterrupt(() =>
              Atom.update(this.cache, current =>
                this.active && current.epoch === epoch && current.result.waiting
                  ? {
                      ...current,
                      result: AsyncResult.failureWithPrevious(Cause.interrupt(), { previous: Option.some(current.result) }),
                      settledRevision: -1,
                    }
                  : current,
              ),
            ),
          ),
        );
      }),
    );
  }

  get dispose() {
    return Effect.andThen(
      Effect.sync(() => {
        this.active = false;
      }),
      this.clear.pipe(Effect.andThen(Atom.set(this.definitions, [])), Effect.andThen(Atom.set(this.definitionFailure, Option.none()))),
    );
  }

  retry(registry: AtomRegistry.AtomRegistry): void {
    if (!this.active || !registry.get(this.inputs)?.isCurrent()) {
      return;
    }

    const current = registry.get(this.cache);

    if (current.result.waiting) {
      return;
    }

    registry.set(this.cache, { ...current, result: AsyncResult.waiting(current.result), settledRevision: -1 });
    registry.set(this.definitionFailure, Option.none());
    void Effect.runPromise(Effect.provideService(this.read(true, current.epoch), AtomRegistry.AtomRegistry, registry)).catch(() => undefined);
  }

  private static immutable(value: SettingsCatalogValue): SettingsCatalogValue {
    const cloned = Schema.decodeUnknownSync(getProductSettings.result)(
      structuredClone(Schema.encodeSync(getProductSettings.result)({ settings: value })),
    ).settings;

    const seen = new WeakSet<object>();
    const freeze = (item: unknown): void => {
      if (item === null || typeof item !== 'object' || seen.has(item)) {
        return;
      }

      seen.add(item);

      for (const key of Reflect.ownKeys(item)) {
        freeze(Reflect.get(item, key));
      }

      Object.freeze(item);
    };

    freeze(cloned);

    return cloned;
  }
}
