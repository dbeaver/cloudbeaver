/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { toLegacyNavigationNodeInfo } from '@cloudbeaver/core-navigation-tree';
import { GraphQLRequestAdmission, type GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { NavGetStructContainersGraphQLGroup } from '@cloudbeaver/core-sdk/effect/navigation';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

import type { IObjectContainerParams, IStructContainers } from '../../ConnectionContainer.js';

const client = GraphQLClient.make(NavGetStructContainersGraphQLGroup);

export function readStructContainers(
  transport: GraphQLTransport['Service'],
  key: IObjectContainerParams,
  enter: () => void,
): Effect.Effect<IStructContainers, unknown> {
  return client.pipe(
    Effect.flatMap(api => api.navGetStructContainers({ ...key, withDetails: false, withFilters: false })),
    Effect.provide(transport.protocolLayer),
    Effect.provideService(GraphQLRequestAdmission, { enter }),
    Effect.map(
      ({ navGetStructContainers: result }) =>
        ({
          parentNode: result.parentNode ? toLegacyNavigationNodeInfo(result.parentNode) : null,
          catalogList: result.catalogList.map(({ catalog, schemaList }) => ({
            catalog: toLegacyNavigationNodeInfo(catalog),
            schemaList: schemaList.map(toLegacyNavigationNodeInfo),
          })),
          schemaList: result.schemaList.map(toLegacyNavigationNodeInfo),
          supportsCatalogChange: result.supportsCatalogChange,
          supportsSchemaChange: result.supportsSchemaChange,
          defaultCatalog: result.defaultCatalog ?? undefined,
          defaultSchema: result.defaultSchema ?? undefined,
          activeCatalog: key.catalogId || undefined,
        }) satisfies IStructContainers,
    ),
  );
}
