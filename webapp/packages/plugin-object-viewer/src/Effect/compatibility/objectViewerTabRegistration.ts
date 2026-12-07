/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionExecutionContexts, ConnectionInfoResource } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { NavNodeManagerService, NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { ConnectionNavNodeService } from '@cloudbeaver/plugin-connections';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import { Context, Effect, Layer } from 'effect';

import { DBObjectPageService } from '../../ObjectPage/DBObjectPageService.js';
import { ObjectViewerTabService } from '../../ObjectViewerTabService.js';

class ObjectViewerTabInputs extends Context.Service<ObjectViewerTabInputs, ConstructorParameters<typeof ObjectViewerTabService>>()(
  'cloudbeaver/ObjectViewerTabInputs',
) {}

class ApplicationObjectViewerTabs extends Context.Service<ApplicationObjectViewerTabs, ObjectViewerTabService>()(
  'cloudbeaver/ApplicationObjectViewerTabs',
) {}

const objectViewerTabsLayer = Layer.effect(
  ApplicationObjectViewerTabs,
  Effect.gen(function* acquireObjectViewerTabs() {
    const inputs = yield* ObjectViewerTabInputs;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new ObjectViewerTabService(...inputs)),
      tabs => Effect.sync(() => tabs.retire()),
    );
  }),
);

export function resolveObjectViewerTabService(provider: IServiceProvider): ObjectViewerTabService {
  const inputs: ConstructorParameters<typeof ObjectViewerTabService> = [
    provider.getService(NavNodeManagerService),
    provider.getService(DBObjectPageService),
    provider.getService(NotificationService),
    provider.getService(NavigationTabsService),
    provider.getService(ConnectionInfoResource),
    provider.getService(ConnectionNavNodeService),
    provider.getService(NavTreeResource),
    provider.getService(ConnectionExecutionContexts),
  ];

  const [registration] = provider.getServices(ApplicationRegistration);

  return registration
    ? Context.get(registration.acquire(objectViewerTabsLayer, Context.make(ObjectViewerTabInputs, inputs)), ApplicationObjectViewerTabs)
    : new ObjectViewerTabService(...inputs);
}
