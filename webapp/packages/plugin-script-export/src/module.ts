/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';

import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { registerLocale } from './LocaleService.js';
import { ScriptExportService } from './ScriptExportService.js';

class ScriptExport extends Context.Service<ScriptExport, ScriptExportService>()('cloudbeaver/ScriptExport') {
  static readonly layer = Layer.effect(
    this,
    Effect.map(ProductUI, ui => new ScriptExportService(ui.dialogs)),
  );
}

export function acquireScriptExport(services?: ApplicationServices): ScriptExportService | undefined {
  const ui = productUI(services);
  return ui && Context.get(ui.registration.acquire(ScriptExport.layer, Context.make(ProductUI, ui)), ScriptExport);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-script-export',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    if (registerBootstrapSlot) {
      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(Bootstrap, registerLocale);
    }

    const script = acquireScriptExport(services);

    if (script) {
      serviceCollection.addTransient(ScriptExportService, value(script));
    } else {
      serviceCollection.addSingleton(ScriptExportService);
    }
  },
});
