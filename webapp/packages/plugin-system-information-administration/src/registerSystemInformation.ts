/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { ProductInfoService } from '@cloudbeaver/plugin-product-information-administration';

import { SystemInformationRegistration } from './SystemInformationRegistration.js';

export function registerSystemInformation(registration: ApplicationRegistration, tabs: ProductInfoService, isExpired: () => boolean): void {
  const project = Effect.gen(function* projectSystemInformation() {
    const owner = yield* SystemInformationRegistration;
    const access = { canLoad: () => owner.isActive() && !isExpired(), runRead: owner.runRead };
    const Panel = importLazyComponent(() => import('./SystemInformation.js').then(m => m.createSystemInformation(access)));

    yield* Effect.acquireRelease(
      Effect.sync(() => tabs.retainSubItem({ ...owner.tab, panel: () => Panel })),
      release =>
        Effect.sync(() => {
          owner.retire();
          release();
        }),
    );
  });

  registration.acquire(Layer.effectDiscard(project).pipe(Layer.provide(SystemInformationRegistration.layer)), Context.empty());
}
