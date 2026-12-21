/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';

import { sessionAuthentication } from '../composition/sessionAuthentication.js';
import type { Authentication } from '../domain/Authentication.js';

interface IAuthenticationAttempt {
  readonly isCurrent: () => boolean;
  readonly run: <A, E>(command: Effect.Effect<A, E, Authentication>) => Promise<A>;
}

export function captureAuthentication(session: EffectSession | undefined, ownsOperation: () => boolean = () => true): IAuthenticationAttempt {
  const authentication = session?.active ? session.registry.get(sessionAuthentication) : null;

  if (!session || !authentication) {
    throw new Error('The authentication session is unavailable');
  }

  const isCurrent = () => ownsOperation() && session.active && session.registry.get(sessionAuthentication) === authentication;

  return {
    isCurrent,
    run: command =>
      Effect.runPromise(
        session.run(
          command.pipe(
            Effect.provide(authentication),
            Effect.provideService(GraphQLRequestAdmission, {
              enter: () => {
                if (!isCurrent()) {
                  throw new Error('The authentication operation was superseded');
                }
              },
            }),
          ),
        ),
      ),
  };
}
