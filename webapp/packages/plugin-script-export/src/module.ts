/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from 'effect';

import { App, Bootstrap, factory, ModuleRegistry } from '@cloudbeaver/core-di';
import { CommonDialogs } from '@cloudbeaver/core-dialogs';
import { Localization } from '@cloudbeaver/core-localization';

import { ScriptExportLocale } from './LocaleService.js';
import { ScriptExportService, ScriptExports } from './ScriptExportService.js';

export const scriptExportsLayer = ScriptExports.layer.pipe(Layer.provide(CommonDialogs.layer));

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-script-export',
  effectLayer: Layer.merge(scriptExportsLayer, ScriptExportLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ScriptExportLocale)), App))
      .addSingleton(ScriptExportService, factory(app => app.getEffectService(ScriptExports), App));
  },
});
