/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';
import { DataPresentations } from '@cloudbeaver/plugin-data-viewer';

import { LocaleService } from './LocaleService.js';
import { DVResultSetGroupingPluginBootstrap } from './DVResultSetGroupingPluginBootstrap.js';

class ResultSetGroupingStartup extends Context.Service<
  ResultSetGroupingStartup,
  { readonly grouping: DVResultSetGroupingPluginBootstrap; readonly locale: LocaleService }
>()('@cloudbeaver/plugin-data-viewer-result-set-grouping/ResultSetGroupingStartup') {
  static readonly layer = Layer.effect(
    ResultSetGroupingStartup,
    Effect.gen(function* makeResultSetGroupingStartup() {
      const presentations = yield* DataPresentations;
      const menus = yield* Menus;
      const actions = yield* Actions;
      const dialogs = yield* CommonDialogs;
      const localization = yield* Localization;
      return ResultSetGroupingStartup.of({
        grouping: new DVResultSetGroupingPluginBootstrap(presentations, menus, actions, dialogs),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-data-viewer-result-set-grouping',
  effectLayer: ResultSetGroupingStartup.layer.pipe(
    Layer.provide(Layer.mergeAll(DataPresentations.layer, actionsAndMenusLayer, CommonDialogs.layer, Localization.layer)),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResultSetGroupingStartup).grouping, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ResultSetGroupingStartup).locale, App));
  },
});
