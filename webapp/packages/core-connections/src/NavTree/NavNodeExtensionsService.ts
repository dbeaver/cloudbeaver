/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2025 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { IExtension } from '@cloudbeaver/core-extensions';
import { NavNodeCatalog, type NavNodeInfoResource, NavNodeManagement, type NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { projectProvider } from '@cloudbeaver/core-projects';

import type { IConnectionInfoParams } from '../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfo, type ConnectionInfoResource } from '../ConnectionInfoResource.js';
import { connectionProvider } from '../extensions/IConnectionProvider.js';
import { objectCatalogProvider } from '../extensions/IObjectCatalogProvider.js';
import { objectSchemaProvider } from '../extensions/IObjectSchemaProvider.js';

export class NavNodeExtensionsService {
  readonly extensions: Array<IExtension<string>>;

  constructor(
    private readonly navNodeInfoResource: NavNodeInfoResource,
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    this.extensions = [
      projectProvider(this.getProject.bind(this)),
      connectionProvider(this.getConnection.bind(this)),
      objectCatalogProvider(this.getDBObjectCatalog.bind(this)),
      objectSchemaProvider(this.getDBObjectSchema.bind(this)),
    ];
  }

  getProject(navNodeId: string): string | undefined {
    const node = this.navNodeInfoResource.get(navNodeId);

    return node?.projectId;
  }

  getConnection(navNodeId: string): IConnectionInfoParams | undefined {
    const node = this.navNodeInfoResource.get(navNodeId);

    if (!node?.projectId) {
      return;
    }

    const connectionKey = this.connectionInfoResource.getConnectionIdForNodeId(node.projectId, node.uri);

    if (!connectionKey) {
      return;
    }

    return connectionKey;
  }

  getDBObjectCatalog(navNodeId: string) {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(navNodeId);

    return nodeInfo.catalogId;
  }

  getDBObjectSchema(navNodeId: string) {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(navNodeId);

    return nodeInfo.schemaId;
  }
}

export class NavNodeExtensions extends Context.Service<NavNodeExtensions, Effect.Effect<NavNodeExtensionsService>>()(
  '@cloudbeaver/core-connections/NavNodeExtensions',
) {
  static readonly layer = Layer.effect(
    NavNodeExtensions,
    Effect.gen(function* makeNavNodeExtensions() {
      const catalog = yield* NavNodeCatalog;
      const navigation = yield* NavNodeManagement;
      const connections = yield* ConnectionInfo;

      return yield* Effect.cached(
        Effect.gen(function* makeNavNodeExtensionsService() {
          const manager = yield* navigation;
          const connectionInfo = yield* connections.resource;

          return new NavNodeExtensionsService(catalog, manager, connectionInfo);
        }),
      );
    }),
  );
}
