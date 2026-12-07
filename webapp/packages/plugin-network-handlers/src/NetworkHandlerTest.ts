/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import type { NetworkHandlerConfigInput } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { toJS } from 'mobx';

import { NetworkHandlerCommands } from './Effect/domain/NetworkHandlerCommands.js';

@injectable(() => [NotificationService, EffectCompatibilityBootstrap])
export class NetworkHandlerTest {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {}

  async test(config: NetworkHandlerConfigInput, projectId: string | undefined, connectionId: string | undefined, signal: AbortSignal): Promise<void> {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || signal.aborted) {
      return;
    }

    const transport = session.registry.get(sessionGraphQLTransport);
    const current = () => !signal.aborted && session.active && session.registry.get(sessionGraphQLTransport) === transport;

    try {
      const input = { projectId, connectionId, config: structuredClone(toJS(config)) };

      if (!transport) {
        throw new Error('The network handler session has no GraphQL transport');
      }

      const request = Effect.flatMap(NetworkHandlerCommands, commands => commands.test(input)).pipe(
        Effect.provide(NetworkHandlerCommands.layer),
        Effect.provide(transport.protocolLayer),
        Effect.provideService(GraphQLRequestAdmission, {
          enter: () => {
            if (!current()) {
              throw new Error('The network handler command was superseded');
            }
          },
        }),
      );

      const info = await Effect.runPromise(session.run(request), { signal });

      if (current()) {
        this.notificationService.logSuccess({
          title: 'plugin_network_handlers_ssh_test_success',
          message: 'Client version: ' + info.clientVersion + '\nServer version: ' + info.serverVersion,
        });
      }
    } catch (exception: any) {
      if (current()) {
        this.notificationService.logException(exception, 'plugin_network_handlers_ssh_test_fail');
      }
    }
  }
}
