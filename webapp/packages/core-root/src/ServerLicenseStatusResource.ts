/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type ServerLicenseStatusFragment } from '@cloudbeaver/core-sdk';

import { type ServerConfigResource, ServerConfiguration } from './ServerConfigResource.js';

export type ServerLicenseStatus = ServerLicenseStatusFragment;

export class ServerLicenseStatusResource extends CachedDataResource<ServerLicenseStatus | null> {
  readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    serverConfigResource: ServerConfigResource,
  ) {
    super(() => null, undefined, []);
    this.releaseListeners = this.sync(serverConfigResource);
  }

  get licenseRequired(): boolean {
    return this.data?.licenseRequired ?? false;
  }

  get licenseValid(): boolean {
    return this.data?.licenseValid ?? false;
  }

  protected async loader(): Promise<ServerLicenseStatus> {
    const { licenseStatus } = await this.graphQLService.sdk.getServerLicenseStatus();

    return licenseStatus;
  }
}

export class ServerLicense extends Context.Service<ServerLicense, ServerLicenseStatusResource>()('@cloudbeaver/core-root/ServerLicense') {
  static readonly layer = Layer.effect(
    ServerLicense,
    Effect.gen(function* makeServerLicense() {
      const graphQL = yield* GraphQLTransport;
      const config = yield* ServerConfiguration;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ServerLicenseStatusResource(graphQL, config)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}
