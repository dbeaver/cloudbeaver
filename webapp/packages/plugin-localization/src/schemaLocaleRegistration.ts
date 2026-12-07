/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';
import { autorun, type IReactionDisposer } from 'mobx';

import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { schemaExtra } from '@cloudbeaver/core-utils';

type SchemaLocaleSource = Pick<LocalizationService, 'currentLanguage' | 'retainProvider'>;

class SchemaLocaleOwner extends Context.Service<SchemaLocaleOwner, SchemaLocaleSource>()('cloudbeaver/SchemaLocaleOwner') {}

const schemaLocaleLayer = Layer.effectDiscard(
  Effect.gen(function* installSchemaLocale() {
    const localization = yield* SchemaLocaleOwner;

    yield* Effect.acquireRelease(
      Effect.sync(() => observeSchemaLocale(localization)),
      dispose => Effect.sync(dispose),
    );

    yield* Effect.acquireRelease(
      Effect.sync(() => localization.retainProvider(loadSchemaLocale)),
      release => Effect.sync(release),
    );
  }),
);

export function registerSchemaLocale(localization: SchemaLocaleSource, registration: ApplicationRegistration): void {
  registration.acquire(schemaLocaleLayer, Context.make(SchemaLocaleOwner, localization));
}

export function observeSchemaLocale(localization: Pick<LocalizationService, 'currentLanguage'>): IReactionDisposer {
  return autorun(() => schemaExtra.setLocale(localization.currentLanguage));
}

export async function loadSchemaLocale(locale: string): Promise<[]> {
  await schemaExtra.loadLocale(locale);
  return [];
}
