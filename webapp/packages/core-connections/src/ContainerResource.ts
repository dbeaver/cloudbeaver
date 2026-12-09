/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { AppAuthentication, type AppAuthService } from '@cloudbeaver/core-authentication';
import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { NavigationTreeCache, type NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { CachedMapResource, isResourceAlias, type ResourceKey, resourceKeyList, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type NavNodeInfoFragment } from '@cloudbeaver/core-sdk';
import { isNull } from '@cloudbeaver/core-utils';

import type { IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionInfo, ConnectionInfoActiveProjectKey, type ConnectionInfoResource, createConnectionParam } from './ConnectionInfoResource.js';

export type ObjectContainer = NavNodeInfoFragment;

export interface ICatalogData {
  catalog: ObjectContainer;
  schemaList: ObjectContainer[];
}

export interface IStructContainers {
  parentNode: ObjectContainer | null;
  catalogList: ICatalogData[];
  schemaList: ObjectContainer[];
  supportsCatalogChange: boolean;
  supportsSchemaChange: boolean;
  defaultCatalog: string | undefined;
  defaultSchema: string | undefined;
  activeCatalog: string | undefined;
}

interface ObjectContainerParams {
  projectId: string;
  connectionId: string;
  catalogId?: string;
}

export class ContainerResource extends CachedMapResource<ObjectContainerParams, IStructContainers> {
  static readonly acquire = Effect.gen(function* acquireConnectionContainers() {
    const graphQL = yield* GraphQLTransport;
    const navigationTree = yield* NavigationTreeCache;
    const connections = yield* ConnectionInfo;
    const authentication = yield* AppAuthentication;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeContainerResource() {
          const tree = yield* navigationTree.resource;
          const info = yield* connections.resource;

          return new ContainerResource(graphQL, tree, info, authentication);
        }),
        resource => Effect.sync(() => resource.releaseListeners()),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly navTreeResource: NavTreeResource,
    private readonly connectionInfoResource: ConnectionInfoResource,
    appAuthService: AppAuthService,
  ) {
    super();

    const stopAuthentication = appAuthService.subscribeAuthentication(this);
    const stopTreePreload = this.subscribePreload(navTreeResource, key => {
      if (isResourceAlias(key)) {
        return '';
      }

      return ResourceKeyUtils.mapKey(
        key,
        key => this.connectionInfoResource.get(createConnectionParam(key.projectId, key.connectionId))?.nodePath || '',
      );
    });

    this.navTreeResource.onDataOutdated.addHandler(this.onTreeOutdated);

    const stopConnectionPreload = this.subscribePreload(connectionInfoResource, () => ConnectionInfoActiveProjectKey);
    const stopGuard = this.subscribeBeforeLoad(
      ExecutorInterrupter.interrupter(key => {
        if (isResourceAlias(key)) {
          return false;
        }

        return !connectionInfoResource.isConnected(ResourceKeyUtils.mapKey(key, key => createConnectionParam(key.projectId, key.connectionId)));
      }),
    );

    this.connectionInfoResource.onItemDelete.addHandler(this.onConnectionDeleted);
    this.connectionInfoResource.onItemUpdate.addHandler(this.onConnectionUpdated);
    this.connectionInfoResource.onClear.addHandler(this.onConnectionsCleared);
    this.releaseCacheLinks = () => {
      stopGuard();
      stopConnectionPreload();
      stopTreePreload();
      stopAuthentication();
    };
  }

  private readonly releaseCacheLinks: () => void;

  private readonly onTreeOutdated = (key: ResourceKey<string>) => {
    ResourceKeyUtils.forEach(key, key => {
      if (isResourceAlias(key)) {
        return;
      }

      const connection = this.connectionInfoResource.getConnectionForNode(key);

      if (connection) {
        this.markOutdated(resourceKeyList(this.keys.filter(key => key.projectId === connection.projectId && key.connectionId === connection.id)));
      }
    });
  };

  private readonly onConnectionDeleted = (key: ResourceKeySimple<IConnectionInfoParams>) =>
    ResourceKeyUtils.forEach(key, key => this.delete({ projectId: key.projectId, connectionId: key.connectionId }));

  private readonly onConnectionUpdated = (key: ResourceKeySimple<IConnectionInfoParams>) =>
    ResourceKeyUtils.forEach(key, key => {
      if (!this.connectionInfoResource.isConnected(key)) {
        this.delete({ projectId: key.projectId, connectionId: key.connectionId });
      }
    });

  private readonly onConnectionsCleared = () => this.clear();

  private releaseListeners(): void {
    this.connectionInfoResource.onClear.removeHandler(this.onConnectionsCleared);
    this.connectionInfoResource.onItemUpdate.removeHandler(this.onConnectionUpdated);
    this.connectionInfoResource.onItemDelete.removeHandler(this.onConnectionDeleted);
    this.navTreeResource.onDataOutdated.removeHandler(this.onTreeOutdated);
    this.releaseCacheLinks();
  }

  getSchema(connectionKey: IConnectionInfoParams, schemaId: string): ObjectContainer | undefined {
    const connectionData = this.get(connectionKey);

    return connectionData?.schemaList.find(schema => schema.name === schemaId);
  }

  getCatalogData(connectionKey: IConnectionInfoParams, catalogId: string): ICatalogData | undefined {
    const connectionData = this.get({ ...connectionKey, catalogId });

    return connectionData?.catalogList.find(catalog => catalog.catalog.name === catalogId);
  }

  protected async loader(originalKey: ResourceKey<ObjectContainerParams>): Promise<Map<ObjectContainerParams, IStructContainers>> {
    if (isResourceAlias(originalKey)) {
      throw new Error('Aliases not supported by this resource');
    }

    const containers = new Map<ObjectContainerParams, IStructContainers>();

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      const { projectId, connectionId, catalogId } = key;
      const { navGetStructContainers } = await this.graphQLService.sdk.navGetStructContainers({
        projectId,
        connectionId,
        catalogId,
        withDetails: false,
        withFilters: false,
      });

      containers.set(
        { projectId, connectionId, catalogId },
        {
          parentNode: navGetStructContainers.parentNode ?? null,
          catalogList: navGetStructContainers.catalogList,
          schemaList: navGetStructContainers.schemaList,
          supportsCatalogChange: navGetStructContainers.supportsCatalogChange,
          supportsSchemaChange: navGetStructContainers.supportsSchemaChange,
          defaultCatalog: navGetStructContainers.defaultCatalog,
          defaultSchema: navGetStructContainers.defaultSchema,
          activeCatalog: catalogId || undefined,
        },
      );
    });

    this.set(resourceKeyList([...containers.keys()]), [...containers.values()]);

    return this.data;
  }

  override isKeyEqual(param: ObjectContainerParams, second: ObjectContainerParams): boolean {
    return param.projectId === second.projectId && param.connectionId === second.connectionId && param.catalogId === second.catalogId;
  }

  protected validateKey(key: ObjectContainerParams): boolean {
    return (
      typeof key === 'object' &&
      typeof key.projectId === 'string' &&
      ['string'].includes(typeof key.connectionId) &&
      (['string', 'undefined'].includes(typeof key.catalogId) || isNull(key.catalogId))
    );
  }
}

export class ConnectionContainers extends Context.Service<ConnectionContainers, { readonly resource: Effect.Effect<ContainerResource> }>()(
  '@cloudbeaver/core-connections/ConnectionContainers',
) {
  static readonly layer = Layer.effect(
    ConnectionContainers,
    Effect.map(ContainerResource.acquire, resource => ConnectionContainers.of({ resource })),
  );
}
