/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SettingsProviderService } from '@cloudbeaver/core-settings';
import { Context, Effect, Layer } from 'effect';

import { ResourceManagerSettingsService } from './ResourceManagerSettingsService.js';

export class ResourceManagerSettingsRegistrationInputs extends Context.Service<ResourceManagerSettingsRegistrationInputs, SettingsProviderService>()(
  'cloudbeaver/ResourceManagerSettingsRegistrationInputs',
) {}

export class ResourceManagerSettingsRegistration extends Context.Service<ResourceManagerSettingsRegistration, ResourceManagerSettingsService>()(
  'cloudbeaver/ResourceManagerSettingsRegistration',
) {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* acquireResourceManagerSettings() {
      const settingsProviderService = yield* ResourceManagerSettingsRegistrationInputs;
      const service = yield* Effect.acquireRelease(
        Effect.sync(() => new ResourceManagerSettingsService(settingsProviderService)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      );

      yield* Effect.sync(() => service.activate());

      return service;
    }),
  );
}
