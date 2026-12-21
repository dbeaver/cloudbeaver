/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ConnectionExecutionContexts, ConnectionExecutionContextService, ConnectionInfoResource } from '@cloudbeaver/core-connections';
import type { ApplicationServices, IServiceProvider } from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';
import { ProductConnections } from '@cloudbeaver/core-connections/module';
import { productUI } from '@cloudbeaver/core-ui/module';

import { SqlDataSourceService } from './SqlDataSourceService.js';

class SqlDataSourceInputs extends Context.Service<SqlDataSourceInputs, ConstructorParameters<typeof SqlDataSourceService>>()(
  'cloudbeaver/SqlDataSourceInputs',
) {}

class ApplicationSqlDataSources extends Context.Service<ApplicationSqlDataSources, SqlDataSourceService>()('cloudbeaver/ApplicationSqlDataSources') {}

const sqlDataSourcesLayer = Layer.effect(
  ApplicationSqlDataSources,
  Effect.gen(function* acquireSqlDataSources() {
    const inputs = yield* SqlDataSourceInputs;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new SqlDataSourceService(...inputs)),
      dataSources => Effect.promise(() => dataSources.retire()),
    );
  }),
);

export function acquireSqlDataSources(services?: ApplicationServices): SqlDataSourceService | undefined {
  const ui = productUI(services);

  if (!services || !ui) {
    return undefined;
  }

  const { contexts, execution, connectionResource } = Context.getUnsafe(services, ProductConnections);
  const inputs = SqlDataSourceInputs.of([contexts, execution, connectionResource]);

  return Context.get(ui.registration.acquire(sqlDataSourcesLayer, Context.make(SqlDataSourceInputs, inputs)), ApplicationSqlDataSources);
}

export function resolveSqlDataSourceService(provider: IServiceProvider): SqlDataSourceService {
  const inputs = [
    provider.getService(ConnectionExecutionContexts),
    provider.getService(ConnectionExecutionContextService),
    provider.getService(ConnectionInfoResource),
  ] satisfies ConstructorParameters<typeof SqlDataSourceService>;

  const [registration] = provider.getServices(ApplicationRegistration);

  return registration
    ? Context.get(registration.acquire(sqlDataSourcesLayer, Context.make(SqlDataSourceInputs, inputs)), ApplicationSqlDataSources)
    : new SqlDataSourceService(...inputs);
}
