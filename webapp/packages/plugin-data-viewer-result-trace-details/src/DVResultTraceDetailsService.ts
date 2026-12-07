/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { getSqlDynamicTrace } from '@cloudbeaver/core-sdk/effect/sql';
import { Effect } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

const client = GraphQLClient.make(GraphQLGroup.make(getSqlDynamicTrace));

@injectable(() => [EffectCompatibilityBootstrap])
export class DVResultTraceDetailsService {
  constructor(private readonly effects: EffectCompatibilityBootstrap) {}

  captureRead(variables: getSqlDynamicTrace.Variables, resultCurrent: () => boolean) {
    const application = this.effects.applicationIfInitialized;
    const session = application?.current;

    if (!session?.active) {
      return undefined;
    }

    const transport = session.registry.get(sessionGraphQLTransport);

    if (!transport) {
      return undefined;
    }

    const isCurrent = () =>
      session.active && application?.current === session && session.registry.get(sessionGraphQLTransport) === transport && resultCurrent();

    const enter = () => {
      if (!isCurrent()) {
        throw new Error('The trace result is no longer current');
      }
    };

    return {
      isCurrent,
      read: () =>
        Effect.runPromise(
          session.run(
            client.pipe(
              Effect.flatMap(api => api.getSqlDynamicTrace(variables)),
              Effect.provide(transport.protocolLayer),
              Effect.provideService(GraphQLRequestAdmission, { enter }),
            ),
          ),
        ),
    };
  }
}
