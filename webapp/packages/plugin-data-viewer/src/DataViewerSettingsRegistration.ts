/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { DataViewerSettingsService } from './DataViewerSettingsService.js';

type DataViewerSettingsInputs = ConstructorParameters<typeof DataViewerSettingsService>;

export class DataViewerSettingsRegistrationInputs extends Context.Service<DataViewerSettingsRegistrationInputs, DataViewerSettingsInputs>()(
  'cloudbeaver/DataViewerSettingsRegistrationInputs',
) {}

export function activateDataViewerSettings(inputs: DataViewerSettingsInputs): DataViewerSettingsService {
  const service = new DataViewerSettingsService(...inputs);

  try {
    service.register();
  } catch (error) {
    try {
      service[Symbol.dispose]();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Data Viewer settings registration failed');
    }

    throw error;
  }

  return service;
}

export class DataViewerSettingsRegistration extends Context.Service<DataViewerSettingsRegistration, DataViewerSettingsService>()(
  'cloudbeaver/DataViewerSettingsRegistration',
) {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* acquireDataViewerSettings() {
      const inputs = yield* DataViewerSettingsRegistrationInputs;

      return yield* Effect.acquireRelease(
        Effect.sync(() => activateDataViewerSettings(inputs)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      );
    }),
  );
}
