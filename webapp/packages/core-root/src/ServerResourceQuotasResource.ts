/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type GraphQLService, GraphQLTransport, type ResourceQuotasFragment } from '@cloudbeaver/core-sdk';

import type { ServerConfigResource } from './ServerConfigResource.js';

export type ServerResourceQuotas = ResourceQuotasFragment['resourceQuotas'];

export class ServerResourceQuotasResource extends CachedDataResource<ServerResourceQuotas | null> {
  private readonly stopConfigurationSync?: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    serverConfigResource?: ServerConfigResource,
  ) {
    super(() => null, undefined, []);

    if (serverConfigResource) {
      this.stopConfigurationSync = this.sync(serverConfigResource);
    }
  }

  /** Release resources owned by direct construction. */
  dispose(): void {
    this.stopConfigurationSync?.();
    this.stopIdleTimer();
  }

  protected async loader(): Promise<ResourceQuotasFragment> {
    const { resourceQuotas } = await this.graphQLService.sdk.getServerResourceQuotas();

    return resourceQuotas.resourceQuotas;
  }
}

export class ServerQuotaResource extends Context.Service<ServerQuotaResource, ServerResourceQuotasResource>()(
  '@cloudbeaver/core-root/ServerQuotaResource',
) {
  static readonly layer = Layer.effect(
    ServerQuotaResource,
    Effect.map(GraphQLTransport, transport => new ServerResourceQuotasResource(transport)),
  );
}
