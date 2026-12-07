/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SettingsManagerService, SettingsProviderService } from '@cloudbeaver/core-settings';
import { Context, Effect, Layer } from 'effect';

import { ResourceEditorSettingsService } from './ResourceEditorSettingsService.js';

export class ResourceEditorSettingsRegistrationInputs extends Context.Service<
  ResourceEditorSettingsRegistrationInputs,
  { readonly settingsProviderService: SettingsProviderService; readonly settingsManagerService: SettingsManagerService }
>()('cloudbeaver/ResourceEditorSettingsRegistrationInputs') {}

export const resourceEditorSettingsRegistrationLayer = Layer.effectDiscard(
  Effect.gen(function* acquireResourceEditorSettings() {
    const { settingsProviderService, settingsManagerService } = yield* ResourceEditorSettingsRegistrationInputs;

    yield* Effect.acquireRelease(
      Effect.sync(() => ResourceEditorSettingsService.activate(settingsProviderService, settingsManagerService)),
      service => Effect.sync(() => service[Symbol.dispose]()),
    );
  }),
);
