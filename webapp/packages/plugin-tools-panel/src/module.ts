/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, Dependency, factory, ModuleRegistry, proxy } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SettingsCatalog, SettingsProviders } from '@cloudbeaver/core-settings';
import { settingsServicesLayer } from '@cloudbeaver/core-settings/module';
import { AppBottomPanel } from '@cloudbeaver/core-ui';
import { Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { ToolsPanelSettingsService } from './ToolsPanelSettingsService.js';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ToolsPanelService } from './ToolsPanel/ToolsPanelService.js';
import { LocaleService } from './LocaleService.js';

export class ToolsPanel extends Context.Service<ToolsPanel, {
  readonly settings: Effect.Effect<ToolsPanelSettingsService>;
  readonly service: Effect.Effect<ToolsPanelService>;
}>()('@cloudbeaver/plugin-tools-panel/ToolsPanel') {
  static readonly layer = Layer.effect(
    ToolsPanel,
    Effect.gen(function* makeToolsPanel() {
      const providers = yield* SettingsProviders;
      const catalog = yield* SettingsCatalog;
      const settings = yield* Effect.cached(Effect.sync(() => new ToolsPanelSettingsService(providers, catalog)));

      return ToolsPanel.of({ settings, service: yield* Effect.cached(Effect.map(settings, preferences => new ToolsPanelService(preferences))) });
    }),
  );
}

export const toolsPanelLayer = ToolsPanel.layer.pipe(Layer.provide(settingsServicesLayer));

class ToolsPanelStartup extends Context.Service<ToolsPanelStartup, {
  readonly locale: LocaleService;
  readonly plugin: Effect.Effect<PluginBootstrap>;
}>()('@cloudbeaver/plugin-tools-panel/ToolsPanelStartup') {
  static readonly layer = Layer.effect(
    ToolsPanelStartup,
    Effect.gen(function* makeToolsPanelStartup() {
      const localization = yield* Localization;
      const menus = yield* Menus;
      const tools = yield* ToolsPanel;
      const panel = yield* AppBottomPanel;

      return ToolsPanelStartup.of({
        locale: new LocaleService(localization),
        plugin: yield* Effect.cached(Effect.map(tools.service, service => new PluginBootstrap(menus, service, panel))),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-tools-panel',
  effectLayer: ToolsPanelStartup.layer.pipe(
    Layer.provideMerge(toolsPanelLayer),
    Layer.provide(Layer.mergeAll(Localization.layer, actionsAndMenusLayer, AppBottomPanel.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(ToolsPanelSettingsService))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ToolsPanelStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ToolsPanelStartup).plugin), App))
      .addSingleton(ToolsPanelSettingsService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ToolsPanel).settings), App))
      .addSingleton(ToolsPanelService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ToolsPanel).service), App));
  },
});
