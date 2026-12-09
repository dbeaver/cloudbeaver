/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { TaskScheduler } from '@cloudbeaver/core-executor';
import { CachedMapAllKey, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import { type AsyncTaskInfoService, AsyncTasks } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport } from '@cloudbeaver/core-sdk';
import { MetadataMap } from '@cloudbeaver/core-utils';

import type { IConnectionInfoParams } from '../CONNECTION_INFO_PARAM_SCHEMA.js';
import { ConnectionExecutionContext } from './ConnectionExecutionContext.js';
import { type ConnectionExecutionContextResource, ExecutionContextCache } from './ConnectionExecutionContextResource.js';

export class ConnectionExecutionContextService {
  static readonly acquire = Effect.gen(function* acquireConnectionExecutionContexts() {
    const cache = yield* ExecutionContextCache;
    const tasks = yield* AsyncTasks;
    const graphQL = yield* GraphQLTransport;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.map(cache.resource, resource => new ConnectionExecutionContextService(resource, tasks.legacy, graphQL)),
        service => Effect.sync(() => service.connectionExecutionContextResource.onItemDelete.removeHandler(service.onContextDeleted)),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  private readonly contexts: MetadataMap<string, ConnectionExecutionContext>;
  private readonly onContextDeleted = (key: ResourceKeySimple<string>) => {
    ResourceKeyUtils.forEach(key, contextId => this.contexts.delete(contextId));
  };
  protected scheduler: TaskScheduler<string>;

  constructor(
    readonly connectionExecutionContextResource: ConnectionExecutionContextResource,
    private readonly asyncTaskInfoService: AsyncTaskInfoService,
    private readonly graphQLService: GraphQLService,
  ) {
    this.contexts = new MetadataMap(
      contextId =>
        new ConnectionExecutionContext(
          contextId,
          this.scheduler,
          this.connectionExecutionContextResource,
          this.asyncTaskInfoService,
          this.graphQLService,
        ),
    );

    this.scheduler = new TaskScheduler((a, b) => a === b);
    this.connectionExecutionContextResource.onItemDelete.addHandler(this.onContextDeleted);
  }

  get(contextId: string): ConnectionExecutionContext | undefined {
    if (!this.connectionExecutionContextResource.has(contextId)) {
      return undefined;
    }

    return this.contexts.get(contextId);
  }

  async load(): Promise<void> {
    await this.connectionExecutionContextResource.load(CachedMapAllKey);
  }

  async create(connectionKey: IConnectionInfoParams, defaultCatalog?: string, defaultSchema?: string): Promise<ConnectionExecutionContext> {
    const context = await this.connectionExecutionContextResource.create(connectionKey, defaultCatalog, defaultSchema);

    return this.contexts.get(context.id);
  }
}

export class ConnectionExecutionContexts extends Context.Service<
  ConnectionExecutionContexts,
  { readonly service: Effect.Effect<ConnectionExecutionContextService> }
>()('@cloudbeaver/core-connections/ConnectionExecutionContexts') {
  static readonly layer = Layer.effect(
    ConnectionExecutionContexts,
    Effect.map(ConnectionExecutionContextService.acquire, service => ConnectionExecutionContexts.of({ service })),
  );
}
