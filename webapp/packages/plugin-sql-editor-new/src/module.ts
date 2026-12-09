/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { SqlEditorModes } from '@cloudbeaver/plugin-sql-editor';

import { PluginBootstrap } from './PluginBootstrap.js';
import { SQLCodeEditorPanelService } from './SQLEditor/SQLCodeEditorPanel/SQLCodeEditorPanelService.js';
import { LocaleService } from './LocaleService.js';

class SqlCodeEditorPanel extends Context.Service<SqlCodeEditorPanel, SQLCodeEditorPanelService>()('@cloudbeaver/plugin-sql-editor-new/SqlCodeEditorPanel') {
  static readonly layer = Layer.effect(SqlCodeEditorPanel, Effect.map(SqlEditorModes, modes => new SQLCodeEditorPanelService(modes)));
}

class SqlCodeEditorStartup extends Context.Service<
  SqlCodeEditorStartup,
  { readonly locale: LocaleService; readonly plugin: PluginBootstrap }
>()('@cloudbeaver/plugin-sql-editor-new/SqlCodeEditorStartup') {
  static readonly layer = Layer.effect(
    SqlCodeEditorStartup,
    Effect.gen(function* makeSqlCodeEditorStartup() {
      const localization = yield* Localization;
      const panel = yield* SqlCodeEditorPanel;
      return SqlCodeEditorStartup.of({ locale: new LocaleService(localization), plugin: new PluginBootstrap(panel) });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-editor-new',
  effectLayer: SqlCodeEditorStartup.layer.pipe(
    Layer.provideMerge(SqlCodeEditorPanel.layer),
    Layer.provide(Layer.merge(Localization.layer, SqlEditorModes.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlCodeEditorStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SqlCodeEditorStartup).plugin, App))
      .addSingleton(SQLCodeEditorPanelService, factory(app => app.getEffectService(SqlCodeEditorPanel), App));
  },
});
