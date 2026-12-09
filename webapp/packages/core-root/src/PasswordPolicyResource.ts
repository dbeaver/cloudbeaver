/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type PasswordPolicyFragment } from '@cloudbeaver/core-sdk';

import { type ServerConfigResource, ServerConfiguration } from './ServerConfigResource.js';

export type PasswordPolicy = PasswordPolicyFragment['passwordPolicyConfiguration'];

export class PasswordPolicyResource extends CachedDataResource<PasswordPolicy | null> {
  readonly releaseListeners: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    serverConfigResource: ServerConfigResource,
  ) {
    super(() => null, undefined, []);
    this.releaseListeners = this.sync(serverConfigResource);
  }

  protected async loader(): Promise<PasswordPolicy> {
    const { passwordPolicy } = await this.graphQLService.sdk.getPasswordPolicy();

    return passwordPolicy.passwordPolicyConfiguration;
  }
}

export class ServerPasswordPolicy extends Context.Service<ServerPasswordPolicy, PasswordPolicyResource>()('@cloudbeaver/core-root/ServerPasswordPolicy') {
  static readonly layer = Layer.effect(
    ServerPasswordPolicy,
    Effect.gen(function* makeServerPasswordPolicy() {
      const graphQL = yield* GraphQLTransport;
      const config = yield* ServerConfiguration;

      return yield* Effect.acquireRelease(
        Effect.sync(() => new PasswordPolicyResource(graphQL, config)),
        resource => Effect.sync(resource.releaseListeners),
      );
    }),
  );
}
