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
import { notificationsLayer } from '@cloudbeaver/core-events/module';
import { Localization } from '@cloudbeaver/core-localization';
import { coreRootLayer } from '@cloudbeaver/core-root/module';
import { ApplicationWindows } from '@cloudbeaver/core-routing';

import { SessionUrlActions } from './CoreSessionActionsBootstrap.js';
import { SessionActionsLocale } from './LocaleService.js';
import { SessionActionsEventHandler, SessionUrlActionEvents } from './SessionActionsEventHandler.js';

const sessionUrlActionsLayer = SessionUrlActions.layer.pipe(
  Layer.provideMerge(SessionUrlActionEvents.layer),
  Layer.provide(Layer.mergeAll(coreRootLayer, notificationsLayer, CommonDialogs.layer, ApplicationWindows.layer)),
);

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-session-actions',
  effectLayer: Layer.merge(sessionUrlActionsLayer, SessionActionsLocale.layer.pipe(Layer.provide(Localization.layer))),

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, factory(app => app.getEffectService(SessionActionsLocale), App))
      .addSingleton(Bootstrap, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionUrlActions)), App))
      .addSingleton(SessionActionsEventHandler, factory(app => app.getEffectRuntime().runSync(app.getEffectService(SessionUrlActionEvents)), App));
  },
});
