/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Effect, Layer, Scope } from 'effect';

import { App, Bootstrap, factory, IServiceProvider, LegacyServices, ModuleRegistry } from '@cloudbeaver/core-di';
import { Notifications } from '@cloudbeaver/core-events';
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { AppOptionsPanel, FormState } from '@cloudbeaver/core-ui';
import { optionsPanelLayer } from '@cloudbeaver/core-ui/module';
import { Actions, Menus } from '@cloudbeaver/core-view';
import { actionsAndMenusLayer } from '@cloudbeaver/core-view/module';

import { LocaleService } from './LocaleService.js';
import { ProjectInfoFormOptionsTabBootstrap } from './ProjectInfoForm/Options/ProjectInfoFormOptionsTabBootstrap.js';
import { ProjectInfoFormService } from './ProjectInfoForm/ProjectInfoFormService.js';
import { ProjectInfoOptionsPanelService } from './ProjectInfoForm/ProjectInfoOptionsPanelService.js';
import { ProjectInfoBootstrap } from './ProjectInfoBootstrap.js';

export class ProjectInfoForms extends Context.Service<ProjectInfoForms, {
  readonly options: Effect.Effect<ProjectInfoOptionsPanelService>;
  readonly form: Effect.Effect<ProjectInfoFormService>;
  readonly menu: Effect.Effect<ProjectInfoBootstrap>;
  readonly tab: Effect.Effect<ProjectInfoFormOptionsTabBootstrap>;
  readonly locale: LocaleService;
}>()('@cloudbeaver/plugin-project-info/ProjectInfoForms') {
  static readonly layer = Layer.effect(
    ProjectInfoForms,
    Effect.gen(function* makeProjectInfoForms() {
      const optionsPanel = yield* AppOptionsPanel;
      const localization = yield* Localization;
      const notifications = yield* Notifications;
      const actions = yield* Actions;
      const menus = yield* Menus;
      const legacy = yield* LegacyServices;
      const scope = yield* Effect.scope;

      const options = yield* Effect.cached(Effect.acquireRelease(
        Effect.map(optionsPanel.service, panel => new ProjectInfoOptionsPanelService(panel)),
        panel => Effect.sync(() => panel.releaseListeners()),
      ).pipe(Scope.provide(scope)));

      const form = yield* Effect.cached(Effect.acquireRelease(
        Effect.gen(function* makeProjectInfoForm() {
          const notificationService = yield* notifications.service;
          const panel = yield* options;
          return new ProjectInfoFormService(
            localization,
            notificationService,
            panel,
            (service, data) => new FormState(legacy.getService(IServiceProvider), service, data),
          );
        }),
        service => Effect.promise(() => service.release()),
      ).pipe(Scope.provide(scope)));

      return ProjectInfoForms.of({
        options,
        form,
        menu: yield* Effect.cached(Effect.map(form, service => new ProjectInfoBootstrap(actions, menus, service))),
        tab: yield* Effect.cached(Effect.map(form, service => new ProjectInfoFormOptionsTabBootstrap(service))),
        locale: new LocaleService(localization),
      });
    }),
  );
}

export const projectInfoFormsLayer = ProjectInfoForms.layer.pipe(
  Layer.provide(Layer.mergeAll(optionsPanelLayer, Localization.layer, notificationsLayer, actionsAndMenusLayer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-project-info',
  effectLayer: projectInfoFormsLayer,

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ProjectInfoForms).menu), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectService(ProjectInfoForms).locale, App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ProjectInfoForms).tab), App))
      .addSingleton(ProjectInfoOptionsPanelService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ProjectInfoForms).options), App))
      .addSingleton(ProjectInfoFormService, factory(app => app.getEffectRuntime().runSync(app.getEffectService(ProjectInfoForms).form), App));
  },
});
