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
import { ActiveUser } from '../domain/ActiveUser.js';
import { UserConfiguration } from '../domain/UserConfiguration.js';

const userWrites = Layer.merge(ActiveUser.layer, UserConfiguration.layer).pipe(Layer.provide(AuthenticationApi.layer));

interface IActiveUserWrite {
  readonly isCurrent: () => boolean;
  readonly run: <A, E>(operation: Effect.Effect<A, E, ActiveUser | UserConfiguration>, onDispatch?: () => void) => Promise<A>;
}

export function captureActiveUserWrite(session: EffectSession | undefined, ownerIsCurrent: () => boolean): IActiveUserWrite {
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

  if (!session || !transport) {
    throw new Error('The active user session is unavailable');
  }

  const isCurrent = () => session.active && session.registry.get(sessionGraphQLTransport) === transport && ownerIsCurrent();

  return {
    isCurrent,
    run: (operation, onDispatch) =>
      Effect.runPromise(
        operation.pipe(
          Effect.provide(userWrites),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, {
            enter: () => {
              if (!isCurrent()) {
                throw new Error('The active user write was superseded');
              }

              onDispatch?.();
            },
          }),
        ),
      ),
  };
}
