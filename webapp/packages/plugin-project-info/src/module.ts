/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ProductSession } from '@cloudbeaver/core-root/module';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { registerLocale } from './LocaleService.js';
import { ProjectInfoFormOptionsTabBootstrap } from './ProjectInfoForm/Options/ProjectInfoFormOptionsTabBootstrap.js';
import { ProjectInfoFormService } from './ProjectInfoForm/ProjectInfoFormService.js';
import { ProjectInfoOptionsPanelService } from './ProjectInfoForm/ProjectInfoOptionsPanelService.js';
import { ProjectInfoBootstrap } from './ProjectInfoBootstrap.js';

class ProjectInfo extends Context.Service<ProjectInfo>()('cloudbeaver/ProjectInfoPanel', {
  make: Effect.gen(function* acquirePanel() {
    const { effects } = yield* ProductSession;
    const { localization, notifications, optionsPanel, view } = yield* ProductUI;
    const panel = yield* Effect.acquireRelease(
      Effect.sync(() => new ProjectInfoOptionsPanelService(optionsPanel)),
      owner => Effect.sync(() => owner.dispose()),
    );

    const form = yield* Effect.acquireRelease(
      Effect.sync(() => new ProjectInfoFormService(localization, notifications, panel, effects)),
      owner => Effect.promise(() => owner[Symbol.asyncDispose]()),
    );

    return {
      panel,
      form,
      bootstrap: new ProjectInfoBootstrap(view.actions, view.menus, form),
      options: new ProjectInfoFormOptionsTabBootstrap(form),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireProjectInfo(services?: ApplicationServices): ProjectInfo['Service'] | undefined {
  const ui = productUI(services);

  if (!ui || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductUI, ui).pipe(Context.add(ProductSession, Context.getUnsafe(services, ProductSession)));

  return Context.get(ui.registration.acquire(ProjectInfo.layer, inputs), ProjectInfo);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-project-info',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireProjectInfo(services);

    if (registerBootstrapSlot && owned) {
      serviceCollection
        .addTransient(ProjectInfoBootstrap, value(owned.bootstrap))
        .addTransient(ProjectInfoFormOptionsTabBootstrap, value(owned.options))
        .addTransient(ProjectInfoFormService, value(owned.form))
        .addTransient(ProjectInfoOptionsPanelService, value(owned.panel));

      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => owned.options);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, ProjectInfoBootstrap)
        .addSingleton(Bootstrap, registerLocale)
        .addSingleton(Bootstrap, ProjectInfoFormOptionsTabBootstrap);
    }

    serviceCollection.addSingleton(ProjectInfoOptionsPanelService).addSingleton(ProjectInfoFormService);
  },
});
