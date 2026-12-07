/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';

import { loadAppLocale } from './loadAppLocale.js';

class AppLocaleOwner extends Context.Service<AppLocaleOwner, Pick<LocalizationService, 'retainProvider'>>()('cloudbeaver/AppLocaleOwner') {}

const appLocaleLayer = Layer.effectDiscard(
  Effect.gen(function* installAppLocale() {
    const owner = yield* AppLocaleOwner;

    yield* Effect.acquireRelease(
      Effect.sync(() => owner.retainProvider(loadAppLocale)),
      release => Effect.sync(release),
    );
  }),
);

export function registerAppLocale(localizationService: Pick<LocalizationService, 'retainProvider'>, registration: ApplicationRegistration): void {
  registration.acquire(appLocaleLayer, Context.make(AppLocaleOwner, localizationService));
}
