/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';
import { CoreSettingsResolver, ROOT_SETTINGS_LAYER, SettingsCatalog, type SettingsManagerService, type SettingsResolverService } from '@cloudbeaver/core-settings';

import { ServerSettingsCatalog, type ServerSettingsManagerService } from './Settings/ServerSettingsManagerService.js';
import { type ServerDefaultSettingsService, ServerSettingsDefaults } from './Settings/ServerDefaultSettingsService.js';
import { SERVER_SETTINGS_LAYER, ServerSettingsOverrides, type ServerSettingsService } from './Settings/ServerSettingsService.js';

export class RootBootstrap extends Bootstrap {
  constructor(
    private readonly settingsResolverService: SettingsResolverService,
    private readonly serverSettingsService: ServerSettingsService,
    private readonly settingsManagerService: SettingsManagerService,
    private readonly serverSettingsManagerService: ServerSettingsManagerService,
    private readonly serverDefaultSettingsService: ServerDefaultSettingsService,
  ) {
    super();
  }

  override register(): void {
    this.settingsManagerService.registerSettings(this.serverSettingsManagerService.getSettingsGetter(), this.serverSettingsManagerService.loaders);
    this.settingsResolverService.addResolver(SERVER_SETTINGS_LAYER, this.serverSettingsService);
    this.settingsResolverService.addResolver(ROOT_SETTINGS_LAYER, this.serverDefaultSettingsService);
  }
}

export class RootSettingsBootstrap extends Context.Service<RootSettingsBootstrap, RootBootstrap>()('@cloudbeaver/core-root/RootSettingsBootstrap') {
  static readonly layer = Layer.effect(
    RootSettingsBootstrap,
    Effect.gen(function* makeRootSettingsBootstrap() {
      const resolver = yield* CoreSettingsResolver;
      const overrides = yield* ServerSettingsOverrides;
      const catalog = yield* SettingsCatalog;
      const serverCatalog = yield* ServerSettingsCatalog;
      const defaults = yield* ServerSettingsDefaults;

      return new RootBootstrap(resolver, overrides, catalog, serverCatalog, defaults);
    }),
  );
}
