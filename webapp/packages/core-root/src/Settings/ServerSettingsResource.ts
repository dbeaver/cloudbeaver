/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type ProductSettings } from '@cloudbeaver/core-sdk';

import { SessionData, type SessionDataResource } from '../SessionDataResource.js';

export type ServerSettings = ProductSettings;

export class ServerSettingsResource extends CachedDataResource<ServerSettings | null> {
  readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    sessionDataResource: SessionDataResource,
  ) {
    super(() => null, undefined, []);
    this.releaseListeners = this.sync(sessionDataResource);
  }

  protected async loader(): Promise<ServerSettings> {
    const { settings } = await this.graphQLService.sdk.getProductSettings();
    return settings as ServerSettings;
  }
}

export class ServerSettingsData extends Context.Service<ServerSettingsData, ServerSettingsResource>()('@cloudbeaver/core-root/ServerSettingsData') {
  static readonly layer = Layer.effect(
    ServerSettingsData,
    Effect.gen(function* makeServerSettingsData() {
      const graphQL = yield* GraphQLTransport;
      const sessionData = yield* SessionData;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new ServerSettingsResource(graphQL, sessionData)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}
