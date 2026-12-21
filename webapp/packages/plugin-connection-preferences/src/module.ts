/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductUI, productUI } from '@cloudbeaver/core-ui/module';
import { connectionPresentation } from '@cloudbeaver/plugin-connections/module';

import {
  Bootstrap,
  ModuleRegistry,
  proxy,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';

import { ConnectionPreferencesBootstrap } from './ConnectionPreferencesBootstrap.js';
import { registerLocale } from './LocaleService.js';
import { ConnectionPreferencesPanelService } from './ConnectionPreferencesPanelService.js';
import { ConnectionPreferencesFormService } from './ConnectionPreferencesForm/ConnectionPreferencesFormService.js';
import { ConnectionPreferencesInfoTabService } from './ConnectionPreferencesForm/ConnectionPreferencesFormInfo/ConnectionPreferencesInfoTabService.js';

class PreferencesPanel extends Context.Service<PreferencesPanel, ConnectionPreferencesPanelService>()('cloudbeaver/ConnectionPreferencesPanel') {}

class PreferencesForm extends Context.Service<PreferencesForm, ConnectionPreferencesFormService>()('cloudbeaver/ConnectionPreferencesForm') {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* acquireForm() {
      const { localization, notifications } = yield* ProductUI;

      return new ConnectionPreferencesFormService(localization, notifications);
    }),
  );
}

export function acquireConnectionPreferencesForm(services?: ApplicationServices): ConnectionPreferencesFormService | undefined {
  const ui = productUI(services);

  if (!ui || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui);

  return Context.get(ui.registration.acquire(PreferencesForm.layer, inputs), PreferencesForm);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-connection-preferences',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const source = connectionPresentation(services);

    const form = acquireConnectionPreferencesForm(services);

    if (registerBootstrapSlot && source && form) {
      const { ui } = source;
      const panelLayer = Layer.effect(
        PreferencesPanel,
        Effect.acquireRelease(
          Effect.sync(() => new ConnectionPreferencesPanelService(ui.optionsPanel, form, source.session.effects)),
          panel => Effect.promise(() => panel[Symbol.asyncDispose]()),
        ),
      );

      const panel = Context.get(ui.registration.acquire(panelLayer, Context.empty()), PreferencesPanel);

      const info = new ConnectionPreferencesInfoTabService(form);
      serviceCollection
        .addTransient(ConnectionPreferencesFormService, value(form))
        .addTransient(ConnectionPreferencesPanelService, value(panel))
        .addTransient(ConnectionPreferencesInfoTabService, value(info));

      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => new ConnectionPreferencesBootstrap(ui.view.actions, ui.view.menus, panel));
      registerBootstrapSlot(() => info);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, proxy(ConnectionPreferencesBootstrap))
        .addSingleton(Bootstrap, proxy(ConnectionPreferencesInfoTabService));
    }

    serviceCollection
      .addSingleton(ConnectionPreferencesInfoTabService)
      .addSingleton(ConnectionPreferencesBootstrap)
      .addSingleton(ConnectionPreferencesPanelService)
      .addSingleton(ConnectionPreferencesFormService);
  },
});
