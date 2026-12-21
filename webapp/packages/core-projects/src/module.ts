/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { ProductSession, ProductServer } from '@cloudbeaver/core-root/module';
import { productUI, ProductUI } from '@cloudbeaver/core-ui/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';

import { UserDataService, UserInfoResource } from '@cloudbeaver/core-authentication';
import {
  type IServiceCollection,
  type ApplicationServices,
  value,
  Bootstrap,
  ModuleRegistry,
  proxy,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { ProjectsService } from './ProjectsService.js';
import { ProjectInfoResource } from './ProjectInfoResource.js';
import { ProjectInfoEventHandler } from './ProjectInfoEventHandler.js';
import { registerLocale } from './LocaleService.js';
import { ProjectDirectoryBootstrap } from './Effect/compatibility/ProjectDirectoryBootstrap.js';
import { ProjectResourceCompatibilityBootstrap } from './Effect/compatibility/ProjectResourceCompatibilityBootstrap.js';
import { bindActiveProjectInputs } from './Effect/compatibility/bindActiveProjectInputs.js';
import { ActiveProjectInputs, ActiveProjectSelection } from './Effect/domain/ActiveProjectSelection.js';
import { bindActiveProjects } from './Effect/state/projectDirectoryState.js';

export class ProductProjects extends Context.Service<ProductProjects>()('cloudbeaver/ProductProjects', {
  make: Effect.gen(function* acquireProductProjects() {
    const { application, effects, config, sessionEvents } = yield* ProductSession;
    const { userResource, userData, storage } = yield* ProductAuthentication;
    const directory = new ProjectDirectoryBootstrap(effects);
    const info = new ProjectInfoResource(directory);
    const selection = yield* ActiveProjectSelection.make.pipe(
      Effect.provideService(ActiveProjectInputs, bindActiveProjectInputs(info, userData, directory)),
    );

    yield* bindActiveProjects(application, selection);
    const hydrated = (storeId: string) => {
      if (storeId === 'user_data') {
        selection.onSelectionCommitted.execute();
      }
    };

    yield* Effect.acquireRelease(
      Effect.sync(() => storage.storage.onSettingsHydrated.addHandler(hydrated)),
      () => Effect.sync(() => storage.storage.onSettingsHydrated.removeHandler(hydrated)),
    );

    return {
      directory,
      info,
      selection,
      projectEvents: new ProjectInfoEventHandler(sessionEvents),
      projects: new ProjectsService(config, info, userResource, userData, directory, selection),
    };
  }),
}) {}

export function bindProductProjects(services: IServiceCollection, source: ProductProjects['Service']): void {
  services
    .addTransient(ProjectDirectoryBootstrap, value(source.directory))
    .addTransient(ProjectInfoResource, value(source.info))
    .addTransient(ProjectInfoEventHandler, value(source.projectEvents))
    .addTransient(ProjectsService, value(source.projects));
}

class ProjectNavigation extends Context.Service<ProjectNavigation>()('cloudbeaver/ProjectNavigation', {
  make: Effect.gen(function* acquireProjectNavigation() {
    const { effects, synchronization } = yield* ProductSession;
    const { status, permissions } = yield* ProductServer;
    const { userResource, auth } = yield* ProductAuthentication;
    const { projects, info, projectEvents } = yield* ProductProjects;
    const { navigation } = yield* ProductUI;

    return yield* Effect.acquireRelease(
      Effect.sync(
        () =>
          new ProjectResourceCompatibilityBootstrap(
            effects,
            info,
            userResource,
            auth,
            status,
            permissions,
            projects,
            navigation,
            projectEvents,
            synchronization,
          ),
      ),
      hook => Effect.sync(() => hook[Symbol.dispose]()),
    );
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-projects',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const ui = productUI(services);

    if (registerBootstrapSlot && services && ui) {
      const projects = Context.getUnsafe(services, ProductProjects);
      const inputs = Context.make(ProductUI, ui).pipe(
        Context.add(ProductProjects, projects),
        Context.add(ProductSession, Context.getUnsafe(services, ProductSession)),
        Context.add(ProductServer, Context.getUnsafe(services, ProductServer)),
        Context.add(ProductAuthentication, Context.getUnsafe(services, ProductAuthentication)),
      );

      const hook = Context.get(ui.registration.acquire(ProjectNavigation.layer, inputs), ProjectNavigation);
      serviceCollection.addTransient(ProjectResourceCompatibilityBootstrap, value(hook));
      registerBootstrapSlot(registerLocale);
      registerBootstrapSlot(() => projects.directory);
      registerBootstrapSlot(() => hook);
    } else {
      serviceCollection
        .addSingleton(Bootstrap, registerLocale)
        .addTransient(Bootstrap, proxy(ProjectDirectoryBootstrap))
        .addSingleton(Bootstrap, ProjectResourceCompatibilityBootstrap);
    }

    if (!serviceCollection.getDescriptors(ProjectDirectoryBootstrap).length) {
      serviceCollection.addSingleton(ProjectDirectoryBootstrap).addSingleton(ProjectInfoResource).addSingleton(ProjectInfoEventHandler);

      if (registerBootstrapSlot) {
        serviceCollection.addSingleton(ProjectsService, provider => {
          const config = provider.getService(ServerConfigResource);
          const info = provider.getService(ProjectInfoResource);
          const user = provider.getService(UserInfoResource);
          const userData = provider.getService(UserDataService);
          const directory = provider.getService(ProjectDirectoryBootstrap);
          const [registration] = provider.getServices(ApplicationRegistration);
          const selection = registration
            ? Context.get(
                registration.acquire(
                  ActiveProjectSelection.layer,
                  Context.make(ActiveProjectInputs, bindActiveProjectInputs(info, userData, directory)),
                ),
                ActiveProjectSelection,
              )
            : undefined;

          return new ProjectsService(config, info, user, userData, directory, selection);
        });
      } else {
        serviceCollection.addSingleton(ProjectsService);
      }
    }
  },
});
