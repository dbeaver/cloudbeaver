/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { DatabaseConnectionNavigatorViewSettingsFragment as ConnectionView } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, type GraphQLTransport, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { getUserConnectionsNavigatorViewSettings } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import { ConnectionNavigatorView, type NavigatorSettingsCommand } from '../domain/ConnectionNavigatorView.js';

export function readConnectionNavigatorSettings(
  session: EffectSession,
  variables: getUserConnectionsNavigatorViewSettings.Variables,
  enter: () => void,
): Promise<ReadonlyArray<ConnectionView>> {
  return Effect.runPromise(
    session.run(
      Effect.gen(function* readNavigatorSettings() {
        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The navigator settings session has no GraphQL transport'));
        }

        return yield* Effect.flatMap(ConnectionNavigatorView, view => view.read(variables)).pipe(
          Effect.provide(ConnectionNavigatorView.layer),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter: () => requireCurrentTransport(session, transport, enter) }),
          Effect.tap(() => Effect.try(() => requireCurrentTransport(session, transport, enter))),
        );
      }),
    ),
  );
}

export async function writeConnectionNavigatorSettings(
  session: EffectSession,
  command: NavigatorSettingsCommand,
  enter: () => void,
): Promise<ConnectionView> {
  const transport = session.registry.get(sessionGraphQLTransport);

  if (!transport) {
    throw new Error('The navigator settings session has no GraphQL transport');
  }

  return await Effect.runPromise(
    Effect.flatMap(ConnectionNavigatorView, view => view.write(command)).pipe(
      Effect.provide(ConnectionNavigatorView.layer),
      Effect.provide(transport.protocolLayer),
      Effect.provideService(GraphQLRequestAdmission, { enter: () => requireCurrentTransport(session, transport, enter) }),
    ),
  );
}

function requireCurrentTransport(session: EffectSession, transport: GraphQLTransport['Service'], enter: () => void): void {
  if (!session.active || session.registry.get(sessionGraphQLTransport) !== transport) {
    throw new Error('The navigator settings transport is no longer current');
  }

  enter();
}
