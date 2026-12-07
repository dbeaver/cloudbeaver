/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { AppAuthService, UserInfoResource } from '@cloudbeaver/core-authentication';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { StorageService } from '@cloudbeaver/core-storage';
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

export function resolveNavigationTabsService(provider: IServiceProvider): NavigationTabsService {
  const inputs = [
    provider.getService(NotificationService),
    provider.getService(StorageService),
    provider.getService(UserInfoResource),
    provider.getService(ProjectsService),
    provider.getService(AdministrationScreenService),
    provider.getService(AppAuthService),
  ] satisfies ConstructorParameters<typeof NavigationTabsService>;

  const [registration] = provider.getServices(ApplicationRegistration);
  const [, storage] = inputs;

  return registration
    ? Context.get(
        registration.acquire(navigationTabsLayer, Context.make(NavigationTabsInputs, [...inputs, storage.retainObservedSettings.bind(storage)])),
        ApplicationNavigationTabs,
      )
    : new NavigationTabsService(...inputs);
}
