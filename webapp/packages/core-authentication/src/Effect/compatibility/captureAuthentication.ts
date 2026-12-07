/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Effect, Layer } from 'effect';

import { AuthenticationApi } from '../api/AuthenticationApi.js';
import { Authentication } from '../domain/Authentication.js';

const capability = Authentication.layer.pipe(Layer.provide(AuthenticationApi.layer));

interface IAuthenticationAttempt {
  readonly isCurrent: () => boolean;
  readonly run: <A, E>(command: Effect.Effect<A, E, Authentication>) => Promise<A>;
}

export function captureAuthentication(session: EffectSession | undefined, ownsOperation: () => boolean = () => true): IAuthenticationAttempt {
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

  if (!session || !transport) {
    throw new Error('The authentication session is unavailable');
  }

  const isCurrent = () => ownsOperation() && session.active && session.registry.get(sessionGraphQLTransport) === transport;

  return {
    isCurrent,
    run: command =>
      Effect.runPromise(
        command.pipe(
          Effect.provide(capability),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, {
            enter: () => {
              if (!isCurrent()) {
                throw new Error('The authentication operation was superseded');
              }
            },
          }),
        ),
      ),
  };
}
