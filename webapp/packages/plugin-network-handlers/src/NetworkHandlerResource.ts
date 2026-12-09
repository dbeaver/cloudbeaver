/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { CachedMapAllKey, CachedMapResource, resourceKeyList } from '@cloudbeaver/core-resource';
import { type ServerConfigResource, ServerConfiguration } from '@cloudbeaver/core-root';
import { type GraphQLService, GraphQLTransport, type NetworkHandlerConfigInput, type NetworkHandlerDescriptor } from '@cloudbeaver/core-sdk';

export const SSH_TUNNEL_ID = 'ssh_tunnel';

export class NetworkHandlerResource extends CachedMapResource<string, NetworkHandlerDescriptor> {
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly notificationService: NotificationService,
    serverConfigResource: ServerConfigResource,
  ) {
    super();
    this.releaseListeners = this.sync(
      serverConfigResource,
      () => {},
      () => CachedMapAllKey,
    );
  }

  readonly releaseListeners: () => void;

  async test(config: NetworkHandlerConfigInput, projectId?: string, connectionId?: string): Promise<void> {
    try {
      const { info } = await this.graphQLService.sdk.testNetworkHandler({ projectId, connectionId, config });
      this.notificationService.logSuccess({
        title: 'plugin_network_handlers_ssh_test_success',
        message: 'Client version: ' + info.clientVersion + '\nServer version: ' + info.serverVersion,
      });
    } catch (exception: any) {
      this.notificationService.logException(exception, 'plugin_network_handlers_ssh_test_fail');
    }
  }

  protected async loader(): Promise<Map<string, NetworkHandlerDescriptor>> {
    const { handlers } = await this.graphQLService.sdk.getNetworkHandlers();

    this.replace(resourceKeyList(handlers.map(handler => handler.id)), handlers);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}

export class NetworkHandlers extends Context.Service<NetworkHandlers, Effect.Effect<NetworkHandlerResource>>()(
  '@cloudbeaver/plugin-network-handlers/NetworkHandlers',
) {
  static readonly layer = Layer.effect(
    NetworkHandlers,
    Effect.gen(function* makeNetworkHandlers() {
      const graphQL = yield* GraphQLTransport;
      const notifications = yield* Notifications;
      const configuration = yield* ServerConfiguration;

      const scope = yield* Effect.scope;
      return yield* Effect.cached(Effect.acquireRelease(
        Effect.map(notifications.service, service => new NetworkHandlerResource(graphQL, service, configuration)),
        resource => Effect.sync(resource.releaseListeners),
      ).pipe(Scope.provide(scope)));
    }),
  );
}
