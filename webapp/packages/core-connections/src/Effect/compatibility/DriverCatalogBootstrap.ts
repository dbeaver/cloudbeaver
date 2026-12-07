/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { DatabaseDriver } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { Atom, AtomRegistry } from 'effect/reactivity';
import { createAtom } from 'mobx';

import type { DriverCatalogListRequest } from '../domain/DriverCatalog.js';
import { driverCatalogLibraryEpoch, driverCatalogLibraryEpochMatches, type DriverCatalogWriteRequest } from '../state/DriverCatalogSnapshot.js';
import { driverCatalogState } from '../state/driverCatalogState.js';
import { driverCatalogPresentation } from './driverCatalogPresentation.js';
import { DriverCatalogCompatibilityError } from './errors/DriverCatalogCompatibilityError.js';
import { DriverLibraryUploadSynchronizationFailed } from './errors/DriverLibraryUploadSynchronizationFailed.js';
import { driverLibraryUploadBinding } from '../composition/initializeDriverCatalogUpload.js';
import { DriverCatalogNotFound } from '../domain/errors/DriverCatalogNotFound.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class DriverCatalogBootstrap extends Bootstrap {
  private readonly queryChanges = createAtom('Driver catalog queries');

  constructor(private readonly runtime: EffectCompatibilityBootstrap) {
    super();
  }

  get snapshot() {
    const binding = this.current();

    return binding ? binding.target.registry.get(binding.state.snapshot) : null;
  }

  get presentation() {
    const binding = this.current();

    if (!binding) {
      return null;
    }

    const value = binding.target.registry.get(driverCatalogPresentation);

    return value.clearEpoch === binding.target.registry.get(binding.state.clearRevision) ? value.drivers : null;
  }

  query(request: DriverCatalogListRequest = {}) {
    this.queryChanges.reportObserved();
    const binding = this.current();

    return binding ? binding.target.registry.get(binding.state.query(request)) : null;
  }

  reportQueryChange(): void {
    this.queryChanges.reportChanged();
  }

  captureDriver(driverId: string, selection: Omit<DriverCatalogListRequest, 'driverId'> = {}) {
    const request = { ...selection, driverId };
    const read = this.captureRead(request, this.query(request)?.result._tag === 'Failure');

    return {
      incarnation: read.incarnation,
      isCurrent: read.isCurrent,
      run: async (signal?: AbortSignal): Promise<DatabaseDriver> => {
        await read.run(signal);

        if (!read.isCurrent()) {
          throw new DriverCatalogCompatibilityError({ incarnation: read.incarnation, reason: 'Superseded' });
        }

        const driver = this.query(request)?.drivers[0];

        if (!driver) {
          throw new DriverCatalogNotFound({ driverId });
        }

        return driver;
      },
    };
  }

  libraryQuery(driverId: string) {
    const binding = this.current();

    return binding ? binding.target.registry.get(binding.state.libraryQuery(driverId)) : null;
  }

  captureRead(request: DriverCatalogListRequest = {}, refresh = false) {
    const captured = Object.freeze({ ...request });
    const binding = this.capture();

    return {
      incarnation: binding.incarnation,
      isCurrent: binding.isCurrent,
      run: (signal?: AbortSignal) =>
        binding.run(
          state => (refresh ? state.refreshSnapshot(captured, binding.clearEpoch) : state.readSnapshot(captured, binding.clearEpoch)),
          signal,
        ),
    };
  }

  captureLibraries(driverId: string, refresh = false) {
    const binding = this.capture();
    const snapshot = binding.snapshot();
    const epoch = snapshot ? driverCatalogLibraryEpoch(snapshot, driverId) : undefined;
    const isCurrent = () => {
      const current = binding.snapshot();

      return current !== null && driverCatalogLibraryEpochMatches(current, driverId, epoch);
    };

    const superseded = (cause?: unknown) => new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'Superseded', cause });

    return {
      incarnation: binding.incarnation,
      isCurrent,
      run: async (signal?: AbortSignal) => {
        if (!isCurrent()) {
          throw superseded();
        }

        try {
          const receipt = await binding.run(
            state =>
              refresh ? state.refreshLibraries(driverId, binding.clearEpoch, epoch) : state.readLibraries(driverId, binding.clearEpoch, epoch),
            signal,
          );

          if (!isCurrent()) {
            throw superseded();
          }

          return receipt;
        } catch (cause) {
          if (!isCurrent()) {
            throw superseded(cause);
          }

          throw cause;
        }
      },
    };
  }

  captureWrite(request: DriverCatalogWriteRequest) {
    const binding = this.capture();
    const token = binding.sync(state => state.captureWrite(request));
    let consumed = false;
    const canSubmit = () => !consumed && binding.isCurrent() && binding.snapshot()?.revision === token.revision;
    const publish = <A, E>(effect: Parameters<typeof binding.sync<A, E>>[0]) => {
      if (consumed) {
        throw new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'AlreadySubmitted' });
      }

      consumed = true;

      return binding.sync(effect);
    };

    return {
      incarnation: binding.incarnation,
      isCurrent: binding.isCurrent,
      canSubmit,
      acceptDriver: (driver: DatabaseDriver) => publish(state => state.acceptDriver(token, driver)),
      acceptCreatedDriver: (driver: DatabaseDriver) => {
        if (token.intent !== 'Create') {
          throw new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'InvalidCreation' });
        }

        const receipt = publish(state => state.acceptDriver(token, driver));

        if (binding.snapshot()?.revision === receipt.revision) {
          binding.updatePresentation(drivers => new Map(drivers).set(driver.id, { isNew: true, timestamp: Date.now() }));
        }

        return receipt;
      },
      acknowledgeDeletion: () => publish(state => state.acknowledgeDeletion(token)),
      acknowledgeInvalidation: () => publish(state => state.acknowledgeInvalidation(token)),
      invalidate: () => {
        if (binding.isCurrent()) {
          consumed = true;
          binding.sync(state => (token.driverId === null ? state.invalidateCatalog : state.invalidateDriver(token.driverId)));
        }
      },
    };
  }

  captureUpload(driverId: string, files: readonly File[]) {
    const binding = this.capture();
    const write = this.captureWrite({ intent: 'Invalidate', driverId });
    const captured = [...files];
    const upload = binding.upload();

    if (!upload || upload.sessionIncarnation !== binding.incarnation) {
      throw new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'MissingUploadBinding' });
    }

    let started = false;

    return {
      incarnation: binding.incarnation,
      isCurrent: binding.isCurrent,
      run: async (signal?: AbortSignal) => {
        if (started) {
          throw new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'AlreadySubmitted' });
        }

        started = true;
        let submitted = false;
        let acknowledged = false;

        try {
          await binding.run(
            state =>
              Effect.gen(function* uploadDriverLibraries() {
                const inputs = yield* Atom.get(state.inputs);

                if (!inputs) {
                  return yield* new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'MissingBindings' });
                }

                const assertCurrent = () => {
                  if (!write.canSubmit()) {
                    throw new DriverCatalogCompatibilityError({ incarnation: binding.incarnation, reason: 'Superseded' });
                  }
                };

                const enter = yield* inputs.admit(false, assertCurrent);

                return yield* upload.work(
                  Effect.gen(function* submitDriverLibraryUpload() {
                    yield* Effect.try({ try: enter, catch: cause => cause });

                    submitted = true;

                    yield* upload.service.upload(driverId, captured);
                    acknowledged = true;
                  }),
                );
              }),
            signal,
          );

          return write.acknowledgeInvalidation();
        } catch (cause) {
          if (submitted && !acknowledged) {
            write.invalidate();
          }

          if (acknowledged) {
            throw new DriverLibraryUploadSynchronizationFailed({ driverId, incarnation: binding.incarnation, cause });
          }

          throw cause;
        }
      },
    };
  }

  invalidate(driverId?: string): void {
    const binding = this.current();

    if (binding) {
      binding.sync(driverId === undefined ? binding.state.invalidateCatalog : binding.state.invalidateDriver(driverId));
    }
  }

  invalidateLibraries(driverId: string): void {
    const binding = this.current();

    if (binding) {
      binding.sync(binding.state.invalidateLibraries(driverId));
    }
  }

  clearSnapshot(): void {
    const binding = this.current();

    if (binding) {
      binding.sync(binding.state.clearSnapshot);
    }
  }

  clearLibraries(driverId?: string): void {
    const binding = this.current();

    if (binding) {
      binding.sync(binding.state.clearLibraries(driverId));
    }
  }

  cleanNewFlags(): void {
    const binding = this.capture();

    if (binding.isCurrent()) {
      binding.updatePresentation(drivers => new Map([...drivers].map(([id, value]) => [id, { ...value, isNew: false }])));
    }
  }

  private current() {
    const application = this.runtime.application;
    const target = application.current;
    const state = target?.active && !application.isDisposed ? target.registry.get(driverCatalogState) : null;

    if (!target || !state) {
      return null;
    }

    return {
      application,
      target,
      state,
      sync: <A, E>(effect: Effect.Effect<A, E, AtomRegistry.AtomRegistry>) =>
        Effect.runSync(Effect.provideService(effect, AtomRegistry.AtomRegistry, target.registry)),
    };
  }

  private capture() {
    const binding = this.current();

    if (!binding && this.runtime.application.current?.active && !this.runtime.application.isDisposed) {
      throw new DriverCatalogCompatibilityError({ incarnation: this.runtime.application.current.incarnation, reason: 'MissingBindings' });
    }

    const epoch = binding?.target.registry.get(binding.state.clearRevision);
    const incarnation = binding?.target.incarnation ?? null;
    const isCurrent = () =>
      binding !== null &&
      binding.target.active &&
      !binding.application.isDisposed &&
      binding.application.current === binding.target &&
      binding.target.registry.get(driverCatalogState) === binding.state &&
      binding.target.registry.get(binding.state.clearRevision) === epoch;

    const requireCurrent = () => {
      if (!binding || !isCurrent()) {
        throw new DriverCatalogCompatibilityError({ incarnation, reason: 'Superseded' });
      }

      return binding;
    };

    return {
      incarnation,
      clearEpoch: epoch,
      isCurrent,
      snapshot: () => (isCurrent() ? binding!.target.registry.get(binding!.state.snapshot) : null),
      upload: () => requireCurrent().target.registry.get(driverLibraryUploadBinding),
      sync: <A, E>(execute: (state: NonNullable<typeof binding>['state']) => Effect.Effect<A, E, AtomRegistry.AtomRegistry>) => {
        const current = requireCurrent();

        return current.sync(execute(current.state));
      },
      updatePresentation: (
        update: (drivers: NonNullable<DriverCatalogBootstrap['presentation']>) => NonNullable<DriverCatalogBootstrap['presentation']>,
      ) => {
        const current = requireCurrent();
        const previous = current.target.registry.get(driverCatalogPresentation);
        current.target.registry.set(driverCatalogPresentation, {
          clearEpoch: epoch!,
          drivers: update(previous.clearEpoch === epoch ? previous.drivers : new Map()),
        });
      },
      run: async <A, E>(
        execute: (state: NonNullable<typeof binding>['state']) => Effect.Effect<A, E, AtomRegistry.AtomRegistry>,
        signal?: AbortSignal,
      ): Promise<A> => {
        const current = requireCurrent();

        try {
          const result = await Effect.runPromise(current.target.run(Effect.suspend(() => execute(requireCurrent().state))), { signal });
          requireCurrent();

          return result;
        } catch (cause) {
          if (!isCurrent()) {
            throw new DriverCatalogCompatibilityError({ incarnation, reason: 'Superseded', cause });
          }

          throw cause;
        }
      },
    };
  }
}
