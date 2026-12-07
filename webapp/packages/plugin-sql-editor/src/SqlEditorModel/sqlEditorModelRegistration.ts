/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';

import { SqlDataSourceService } from '../SqlDataSource/SqlDataSourceService.js';
import { SqlEditorService } from '../SqlEditorService.js';
import { SqlEditorSettingsService } from '../SqlEditorSettingsService.js';
import { SqlEditorModel } from './SqlEditorModel.js';
import { SqlEditorModelService } from './SqlEditorModelService.js';

class SqlEditorModelInputs extends Context.Service<SqlEditorModelInputs, ConstructorParameters<typeof SqlEditorModel>>()(
  'cloudbeaver/SqlEditorModelInputs',
) {}

class ApplicationSqlEditorModels extends Context.Service<ApplicationSqlEditorModels, SqlEditorModelService>()(
  'cloudbeaver/ApplicationSqlEditorModels',
) {}

const sqlEditorModelsLayer = Layer.effect(
  ApplicationSqlEditorModels,
  Effect.gen(function* acquireSqlEditorModels() {
    const inputs = yield* SqlEditorModelInputs;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new SqlEditorModelService(() => new SqlEditorModel(...inputs))),
      models => Effect.promise(() => models.retire()),
    );
  }),
);

export function resolveSqlEditorModelService(provider: IServiceProvider): SqlEditorModelService {
  const inputs = [
    provider.getService(SqlDataSourceService),
    provider.getService(SqlEditorService),
    provider.getService(NotificationService),
    provider.getService(SqlEditorSettingsService),
  ] satisfies ConstructorParameters<typeof SqlEditorModel>;

  const [registration] = provider.getServices(ApplicationRegistration);

  return registration
    ? Context.get(registration.acquire(sqlEditorModelsLayer, Context.make(SqlEditorModelInputs, inputs)), ApplicationSqlEditorModels)
    : new SqlEditorModelService(() => new SqlEditorModel(...inputs));
}
