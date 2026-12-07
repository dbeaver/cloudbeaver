/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';

import { EnvironmentService } from './EnvironmentService.js';
import type { IResponseInterceptor } from './IResponseInterceptor.js';
import { createGraphQLTransport, type GraphQLTransport } from './effect/transport/GraphQLTransport.js';

@injectable(() => [EnvironmentService])
export class GraphQLService {
  readonly transport: GraphQLTransport['Service'];

  get sdk(): GraphQLTransport['Service']['sdk'] {
    return this.transport.sdk;
  }

  set sdk(sdk: GraphQLTransport['Service']['sdk']) {
    this.transport.sdk = sdk;
  }

  get client(): GraphQLTransport['Service']['client'] {
    return this.transport.client;
  }

  get effectProtocol(): GraphQLTransport['Service']['protocolLayer'] {
    return this.transport.protocolLayer;
  }

  constructor(environmentService: EnvironmentService, transport?: GraphQLTransport['Service']) {
    this.transport = transport ?? createGraphQLTransport(environmentService.gqlEndpoint);
  }

  registerInterceptor(interceptor: IResponseInterceptor): void {
    this.transport.registerInterceptor(interceptor);
  }

  enableRequests(): void {
    this.transport.enableRequests();
  }

  blockRequests(reason: Error | string): void {
    this.transport.blockRequests(reason);
  }
}
