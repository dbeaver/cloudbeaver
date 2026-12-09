/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { type GraphQLService, GraphQLTransport, type WsSocketConnectedEvent } from '@cloudbeaver/core-sdk';

import { ServerNodeError } from './ServerNodeError.js';
import { ServerEventId, type SessionEventSource, SessionEvents } from './SessionEventSource.js';

export class ServerNodeService {
  static readonly acquire = Effect.gen(function* acquireServerNode() {
    const graphQL = yield* GraphQLTransport;
    const events = yield* SessionEvents;
    const scope = yield* Effect.scope;

    // The global event listener activates the session transport. Keep it lazy until first use.
    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.sync(() => new ServerNodeService(graphQL, events)),
        node => Effect.sync(node.unsubscribe),
      ).pipe(Effect.provideService(Scope.Scope, scope)),
    );
  });

  private applicationRunId: string | null;
  private readonly unsubscribe: () => void;
  onApplicationRunIdChange: IExecutor;
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly sessionEventSource: SessionEventSource,
  ) {
    this.onApplicationRunIdChange = new Executor();
    this.applicationRunId = null;
    this.unsubscribe = this.sessionEventSource.onEvent<WsSocketConnectedEvent>(ServerEventId.CbSessionWebsocketConnected, data => {
      this.applicationRunIdChanged(data.applicationRunId);
    });
  }

  private applicationRunIdChanged(applicationRunId: string): void {
    if (this.applicationRunId === null) {
      this.applicationRunId = applicationRunId;
      return;
    }

    if (this.applicationRunId === applicationRunId) {
      return;
    }

    this.applicationRunId = applicationRunId;
    this.graphQLService.blockRequests(new ServerNodeError('Server node changed'));
    this.sessionEventSource.disconnect();
    this.onApplicationRunIdChange.execute();
  }
}

export class ServerNode extends Context.Service<ServerNode, Effect.Effect<ServerNodeService>>()('@cloudbeaver/core-root/ServerNode') {
  static readonly layer = Layer.effect(ServerNode, ServerNodeService.acquire);
}
