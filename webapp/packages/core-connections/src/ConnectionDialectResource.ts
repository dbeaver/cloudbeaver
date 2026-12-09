/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { ExecutorInterrupter } from '@cloudbeaver/core-executor';
import { ActiveProjects, type ProjectsService } from '@cloudbeaver/core-projects';
import { CachedMapAllKey, CachedMapResource, type ResourceKey, resourceKeyList, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type SqlDialectInfo } from '@cloudbeaver/core-sdk';

import type { IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import type { IConnectionExecutionContextInfo } from './ConnectionExecutionContext/ConnectionExecutionContextResource.js';
import {
  ConnectionInfo,
  ConnectionInfoActiveProjectKey,
  ConnectionInfoProjectKey,
  type ConnectionInfoResource,
  isConnectionInfoParamEqual,
} from './ConnectionInfoResource.js';

export type ConnectionDialect = SqlDialectInfo;

export class ConnectionDialectResource extends CachedMapResource<IConnectionInfoParams, ConnectionDialect> {
  constructor(
    private readonly graphQLService: GraphQLService,
    projectsService: ProjectsService,
    connectionInfoResource: ConnectionInfoResource,
  ) {
    super();
    const stopSync = this.sync(connectionInfoResource);
    this.aliases.add(ConnectionInfoProjectKey, param =>
      resourceKeyList(connectionInfoResource.keys.filter(key => param.options.projectIds.includes(key.projectId))),
    );

    this.aliases.add(ConnectionInfoActiveProjectKey, () =>
      resourceKeyList(connectionInfoResource.keys.filter(key => projectsService.activeProjects.some(({ id }) => id === key.projectId))),
    );

    this.aliases.replace(CachedMapAllKey, () => resourceKeyList(connectionInfoResource.keys));
    const stopGuard = this.subscribeBeforeLoad(ExecutorInterrupter.interrupter(key => !connectionInfoResource.isConnected(key)));
    this.releaseListeners = () => {
      stopGuard();
      stopSync();
    };
  }

  readonly releaseListeners: () => void;

  async formatScript(context: IConnectionExecutionContextInfo, query: string): Promise<string> {
    const result = await this.graphQLService.sdk.formatSqlQuery({
      projectId: context.projectId,
      connectionId: context.connectionId,
      contextId: context.id,
      query,
    });

    return result.query;
  }

  protected async loader(
    originalKey: ResourceKey<IConnectionInfoParams>,
    includes: string[],
  ): Promise<Map<IConnectionInfoParams, ConnectionDialect>> {
    const dialects: ConnectionDialect[] = [];
    const keys = ResourceKeyUtils.toList(this.aliases.transformToKey(originalKey));

    for (const key of keys) {
      const { dialect } = await this.graphQLService.sdk.querySqlDialectInfo({
        ...key,
        ...this.getIncludesMap(key, includes),
      });

      if (!dialect) {
        throw new Error('Dialect not found');
      }

      dialects.push(dialect);
    }

    this.set(keys, dialects);

    return this.data;
  }

  override isKeyEqual(param: IConnectionInfoParams, second: IConnectionInfoParams): boolean {
    return isConnectionInfoParamEqual(param, second);
  }

  protected validateKey(key: IConnectionInfoParams): boolean {
    return typeof key === 'object' && typeof key.projectId === 'string' && ['string'].includes(typeof key.connectionId);
  }
}

export class ConnectionDialects extends Context.Service<ConnectionDialects, { readonly resource: Effect.Effect<ConnectionDialectResource> }>()(
  '@cloudbeaver/core-connections/ConnectionDialects',
) {
  static readonly layer = Layer.effect(
    ConnectionDialects,
    Effect.gen(function* makeConnectionDialects() {
      const graphQL = yield* GraphQLTransport;
      const activeProjects = yield* ActiveProjects;
      const connectionInfo = yield* ConnectionInfo;
      const scope = yield* Effect.scope;
      const resource = yield* Effect.cached(
        Effect.acquireRelease(Effect.gen(function* makeConnectionDialectResource() {
          const projects = yield* activeProjects.service;
          const connections = yield* connectionInfo.resource;

          return new ConnectionDialectResource(graphQL, projects, connections);
        }), dialect => Effect.sync(dialect.releaseListeners)).pipe(Scope.provide(scope)),
      );

      return ConnectionDialects.of({ resource });
    }),
  );
}
