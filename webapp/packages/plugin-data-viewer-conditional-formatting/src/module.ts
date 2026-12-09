/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';

import { App, Bootstrap, factory, type IModule, ModuleRegistry } from '@cloudbeaver/core-di';
import { Localization } from '@cloudbeaver/core-localization';
import { ThemeRuntime } from '@cloudbeaver/core-theming';
import { themeLayer } from '@cloudbeaver/core-theming/module';
import {
  DataPresentations,
  IDatabaseDataFormatAction,
  IDatabaseDataMetadataAction,
  IDatabaseDataViewAction,
  resultAction,
  resultActionLayerFrom,
} from '@cloudbeaver/plugin-data-viewer';
import { LocaleService } from './LocaleService.js';
import { DVConditionalFormattingPluginBootstrap } from './DVConditionalFormattingPluginBootstrap.js';
import { GridConditionalFormattingAction } from './GridConditionalFormattingAction.js';

class ConditionalFormattingStartup extends Context.Service<
  ConditionalFormattingStartup,
  { readonly locale: LocaleService; readonly presentation: DVConditionalFormattingPluginBootstrap }
>()('@cloudbeaver/plugin-data-viewer-conditional-formatting/ConditionalFormattingStartup') {
  static readonly layer = Layer.effect(
    ConditionalFormattingStartup,
    Effect.gen(function* makeConditionalFormattingStartup() {
      const localization = yield* Localization;
      const presentations = yield* DataPresentations;
      return ConditionalFormattingStartup.of({
        locale: new LocaleService(localization),
        presentation: new DVConditionalFormattingPluginBootstrap(presentations),
      });
    }),
  );
}

const conditionalFormattingActionsLayer = resultActionLayerFrom(
    Effect.map(ThemeRuntime, theme => [
      resultAction(GridConditionalFormattingAction, ({ source, result, getAction }) =>
        new GridConditionalFormattingAction(
          source,
          result,
          getAction(IDatabaseDataViewAction),
          getAction(IDatabaseDataFormatAction),
          getAction(IDatabaseDataMetadataAction),
          Effect.runSync(theme.service),
        ),
      ),
    ]),
).pipe(Layer.provide(themeLayer));

const conditionalFormattingModule: IModule = {
  name: '@cloudbeaver/plugin-data-viewer-conditional-formatting',
  effectLayer: Layer.merge(
    conditionalFormattingActionsLayer,
    ConditionalFormattingStartup.layer.pipe(Layer.provide(Layer.merge(Localization.layer, DataPresentations.layer))),
  ),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConditionalFormattingStartup).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ConditionalFormattingStartup).presentation, App));
  },
};

export default ModuleRegistry.add(conditionalFormattingModule);
