/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CustomGraphQLClient } from '../../CustomGraphQLClient.js';
import { connectionConfigurationExtension } from '../../Extensions/connectionConfigurationExtension.js';
import { uploadBlobResultSetExtension } from '../../Extensions/uploadBlobResultSetExtension.js';
import { uploadDriverLibraryExtension } from '../../Extensions/uploadDriverLibraryExtension.js';
import { uploadResultDataExtension } from '../../Extensions/uploadResultDataExtension.js';
import type { IResponseInterceptor } from '../../IResponseInterceptor.js';
import { getSdk } from '../../sdk.js';
import { graphQLProtocolLayer } from '../graphQLProtocolLayer.js';

export function createGraphQLTransport(gqlEndpoint: string) {
  const client = new CustomGraphQLClient(gqlEndpoint);
  const sdk = {
    ...getSdk(client),
    ...connectionConfigurationExtension(client),
    ...uploadDriverLibraryExtension(client),
    ...uploadBlobResultSetExtension(client),
    ...uploadResultDataExtension(client),
  };

  const protocolLayer = graphQLProtocolLayer(gqlEndpoint, { dispatch: client.fetchNative.bind(client) });

  return {
    gqlEndpoint,
    client,
    sdk,
    protocolLayer,
    registerInterceptor: (interceptor: IResponseInterceptor) => client.registerInterceptor(interceptor),
    retainInterceptor: (interceptor: IResponseInterceptor) => client.retainInterceptor(interceptor),
    enableRequests: () => client.enableRequests(),
    blockRequests: (reason: Error | string) => client.blockRequests(reason),
  };
}

export class GraphQLTransport extends Context.Service<GraphQLTransport>()('cloudbeaver/GraphQLTransport', {
  make: (gqlEndpoint: string) => Effect.sync(() => createGraphQLTransport(gqlEndpoint)),
}) {
  static layer(gqlEndpoint: string) {
    return Layer.effect(this, this.make(gqlEndpoint));
  }

  static readonly protocolLayer = Layer.unwrap(Effect.map(this, transport => transport.protocolLayer));
}
