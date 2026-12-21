/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Context, Effect, Layer, type Scope } from 'effect';
import { Atom, type AtomRegistry } from 'effect/reactivity';

import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { ActiveUser } from '../domain/ActiveUser.js';
import { Authentication } from '../domain/Authentication.js';
import { AuthenticationProviders } from '../domain/AuthenticationProviders.js';
import { UserConfiguration } from '../domain/UserConfiguration.js';

export const authenticationLayer = Layer.mergeAll(
  Authentication.layer,
  ActiveUser.layer,
  AuthenticationProviders.layer,
  UserConfiguration.layer,
).pipe(Layer.provide(AuthenticationApi.layer));

type Services = Layer.Success<typeof authenticationLayer>;
const composed = Atom.make<Context.Context<Services> | null>(null).pipe(Atom.keepAlive);

export function initializeSessionAuthentication(
  services: Context.Context<Services>,
): Effect.Effect<void, never, Scope.Scope | AtomRegistry.AtomRegistry> {
  const selected = Context.pick(Authentication, ActiveUser, AuthenticationProviders, UserConfiguration)(services);
  return Effect.acquireRelease(Atom.set(composed, selected), () => Atom.set(composed, null));
}

export const sessionAuthentication = Atom.make(get => {
  const transport = get(sessionGraphQLTransport);
  const services = get(composed);

  if (!transport) {
    return null;
  }

  return services ? Layer.succeedContext(services) : authenticationLayer.pipe(Layer.provide(transport.protocolLayer));
}).pipe(Atom.keepAlive);
