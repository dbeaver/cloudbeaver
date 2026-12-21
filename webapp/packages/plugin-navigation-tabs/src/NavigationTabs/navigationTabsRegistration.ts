/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { acquireAdministrationScreen } from '@cloudbeaver/core-administration/module';
import { ProductAuthentication } from '@cloudbeaver/core-authentication/module';
import type { ApplicationServices } from '@cloudbeaver/core-di';
import { ProductProjects } from '@cloudbeaver/core-projects/module';
import { productUI } from '@cloudbeaver/core-ui/module';
import { Context, Effect, Layer } from 'effect';

import { NavigationTabsService } from './NavigationTabsService.js';

class NavigationTabsInputs extends Context.Service<NavigationTabsInputs, ConstructorParameters<typeof NavigationTabsService>>()(
  'cloudbeaver/NavigationTabsInputs',
) {}

class ApplicationNavigationTabs extends Context.Service<ApplicationNavigationTabs, NavigationTabsService>()(
  'cloudbeaver/ApplicationNavigationTabs',
) {}

const navigationTabsLayer = Layer.effect(
  ApplicationNavigationTabs,
  Effect.gen(function* acquireNavigationTabs() {
    const inputs = yield* NavigationTabsInputs;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new NavigationTabsService(...inputs)),
      tabs => Effect.promise(() => tabs.retire()),
    );
  }),
);

export function acquireNavigationTabs(services?: ApplicationServices): NavigationTabsService | undefined {
  const ui = productUI(services);
  const admin = acquireAdministrationScreen(services);

  if (!services || !ui || !admin) {
    return undefined;
  }

  const {
    storage: { storage },
    userResource,
    auth,
  } = Context.getUnsafe(services, ProductAuthentication);

  const { projects } = Context.getUnsafe(services, ProductProjects);
  const inputs = NavigationTabsInputs.of([
    ui.notifications,
    storage,
    userResource,
    projects,
    admin.screen,
    auth,
    storage.retainObservedSettings.bind(storage),
  ]);

  return Context.get(ui.registration.acquire(navigationTabsLayer, Context.make(NavigationTabsInputs, inputs)), ApplicationNavigationTabs);
}
