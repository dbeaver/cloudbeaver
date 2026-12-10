/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, test } from 'vitest';

import { createContainer, Layer } from '@cloudbeaver/core-di';
import { ROOT_SETTINGS_LAYER, SettingsResolverService, SettingsSource } from '@cloudbeaver/core-settings';
import coreSettingsModule from '@cloudbeaver/core-settings/module';

import { AuthSettingsService } from './AuthSettingsService.js';

class TestSettingsSource extends SettingsSource {
  private readonly values = new Map<string, unknown>();

  set(key: string, value: unknown): void {
    this.update(() => this.values.set(key, value));
  }

  has(key: string): boolean {
    return this.values.has(key);
  }

  getValue(key: string): unknown {
    return this.values.get(key);
  }

  protected getSnapshot(): Record<string, unknown> {
    return Object.fromEntries(this.values);
  }
}

function setup() {
  const container = createContainer(Layer.wireAll([coreSettingsModule, Layer.classes(AuthSettingsService)]));
  const source = new TestSettingsSource();

  container.getUnsafe(SettingsResolverService).addResolver(ROOT_SETTINGS_LAYER, source);

  return { settings: container.getUnsafe(AuthSettingsService), source };
}

describe('AuthSettingsService', () => {
  test('anonymous access is allowed by default', () => {
    const { settings } = setup();

    expect(settings.disableAnonymousAccess).toBe(false);
  });

  test('reads the value from settings', () => {
    const { settings, source } = setup();

    source.set('core.authentication.disableAnonymousAccess', true);

    expect(settings.disableAnonymousAccess).toBe(true);
  });

  test('accepts the string form the server sends', () => {
    const { settings, source } = setup();

    source.set('core.authentication.disableAnonymousAccess', 'true');

    expect(settings.disableAnonymousAccess).toBe(true);
  });
});
