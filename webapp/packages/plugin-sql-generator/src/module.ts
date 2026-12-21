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
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ProductEvents } from '@cloudbeaver/core-events/module';
import { ApplicationDialogs } from '@cloudbeaver/core-dialogs/module';
import { ProductView } from '@cloudbeaver/core-view/module';
import { ProductNavigation } from '@cloudbeaver/core-navigation-tree/module';
import { SqlGeneratorsBootstrap } from './SqlGenerators/SqlGeneratorsBootstrap.js';
import { SqlGeneratorCatalog } from './SqlGenerators/SqlGeneratorCatalog.js';
import { SqlGenerationRequests } from './SqlGenerators/SqlGenerationRequests.js';
import { SqlGenerationService } from './SqlGenerators/SqlGenerationService.js';
import { ScriptPreviewService } from './ScriptPreview/ScriptPreviewService.js';
import { registerLocale } from './LocaleService.js';
import { GeneratorMenuBootstrap } from './GeneratorMenuBootstrap.js';

class SqlGenerators extends Context.Service<SqlGenerators>()('cloudbeaver/SqlGenerators', {
  make: Effect.gen(function* acquireGenerators() {
    const { tasks, effects, settings } = yield* ProductSession;
    const { notifications } = yield* ProductEvents;
    const dialogs = yield* ApplicationDialogs;
    const { menus, actions } = yield* ProductView;
    const { navTreeResource } = yield* ProductNavigation;
    const catalog = new SqlGeneratorCatalog(navTreeResource, effects);
    const requests = new SqlGenerationRequests(tasks, effects);
    const generation = new SqlGenerationService(dialogs, notifications);
    const preview = new ScriptPreviewService(effects, dialogs, notifications);

    return {
      catalog,
      requests,
      generation,
      preview,
      settings,
      navTreeResource,
      menu: new GeneratorMenuBootstrap(preview, actions, menus),
      bootstrap: new SqlGeneratorsBootstrap(catalog, generation, menus, navTreeResource),
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export function acquireSqlGenerators(services?: ApplicationServices): SqlGenerators['Service'] | undefined {
  const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

  if (!registration || !services) {
    return undefined;
  }

  const inputs = Context.make(ProductSession, Context.getUnsafe(services, ProductSession)).pipe(
    Context.add(ProductEvents, Context.getUnsafe(services, ProductEvents)),
    Context.add(ApplicationDialogs, Context.getUnsafe(services, ApplicationDialogs)),
    Context.add(ProductView, Context.getUnsafe(services, ProductView)),
    Context.add(ProductNavigation, Context.getUnsafe(services, ProductNavigation)),
  );

  return Context.get(registration.acquire(SqlGenerators.layer, inputs), SqlGenerators);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-sql-generator',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const owned = acquireSqlGenerators(services);

    if (registerBootstrapSlot && owned) {
      serviceCollection
        .addTransient(SqlGeneratorCatalog, value(owned.catalog))
        .addTransient(SqlGenerationRequests, value(owned.requests))
        .addTransient(SqlGenerationService, value(owned.generation))
        .addTransient(ScriptPreviewService, value(owned.preview))
        .addTransient(GeneratorMenuBootstrap, value(owned.menu))
        .addTransient(SqlGeneratorsBootstrap, value(owned.bootstrap));

      registerBootstrapSlot(() => owned.menu);
      registerBootstrapSlot(() => owned.bootstrap);
      registerBootstrapSlot(registerLocale);

      return;
    } else {
      serviceCollection
        .addSingleton(Bootstrap, GeneratorMenuBootstrap)
        .addSingleton(Bootstrap, SqlGeneratorsBootstrap)
        .addSingleton(Bootstrap, registerLocale);
    }

    serviceCollection
      .addSingleton(SqlGeneratorCatalog)
      .addSingleton(SqlGenerationRequests)
      .addSingleton(SqlGenerationService)
      .addSingleton(ScriptPreviewService);
  },
});
