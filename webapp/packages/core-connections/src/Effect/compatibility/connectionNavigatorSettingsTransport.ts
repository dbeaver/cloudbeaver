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
import { Effect, type Scope } from 'effect';
import { Atom, type AtomRegistry } from 'effect/reactivity';

import { ConnectionNavigatorView, type NavigatorSettingsCommand } from '../domain/ConnectionNavigatorView.js';

const navigator = Atom.make<ConnectionNavigatorView['Service'] | null>(null).pipe(Atom.keepAlive);

export function initializeConnectionNavigatorView(
  service: ConnectionNavigatorView['Service'],
): Effect.Effect<void, never, Scope.Scope | AtomRegistry.AtomRegistry> {
  return Effect.acquireRelease(Atom.set(navigator, service), () => Atom.set(navigator, null));
}

function withNavigator<A, E>(session: EffectSession, enter: () => void, run: (view: ConnectionNavigatorView['Service']) => Effect.Effect<A, E>) {
  return Effect.gen(function* navigatorRequest() {
    if (!session.active) {
      return yield* Effect.fail(new Error('The navigator session has been retired'));
    }

    const transport = session.registry.get(sessionGraphQLTransport);

    if (!transport) {
      return yield* Effect.fail(new Error('The navigator settings session has no GraphQL transport'));
    }

    const service = session.registry.get(navigator);
    const request = service
      ? run(service)
      : Effect.flatMap(ConnectionNavigatorView, run).pipe(Effect.provide(ConnectionNavigatorView.layer), Effect.provide(transport.protocolLayer));

    return yield* request.pipe(Effect.provideService(GraphQLRequestAdmission, { enter: () => requireCurrentTransport(session, transport, enter) }));
  });
}

export function readConnectionNavigatorSettings(
  session: EffectSession,
  variables: getUserConnectionsNavigatorViewSettings.Variables,
  enter: () => void,
): Effect.Effect<readonly ConnectionView[], unknown> {
  return session.run(withNavigator(session, enter, view => view.read(variables)));
}

export function writeConnectionNavigatorSettings(
  session: EffectSession,
  command: NavigatorSettingsCommand,
  enter: () => void,
): Effect.Effect<ConnectionView, unknown> {
  return withNavigator(session, enter, view => view.write(command));
}

function requireCurrentTransport(session: EffectSession, transport: GraphQLTransport['Service'], enter: () => void): void {
  if (!session.active || session.registry.get(sessionGraphQLTransport) !== transport) {
    throw new Error('The navigator settings transport is no longer current');
  }

  enter();
}
