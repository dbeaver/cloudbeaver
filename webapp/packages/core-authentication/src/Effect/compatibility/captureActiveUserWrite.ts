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
import type { ActiveUser } from '../domain/ActiveUser.js';
import type { UserConfiguration } from '../domain/UserConfiguration.js';

interface IActiveUserWrite {
  readonly isCurrent: () => boolean;
  readonly run: <A, E>(operation: Effect.Effect<A, E, ActiveUser | UserConfiguration>, onDispatch?: () => void) => Promise<A>;
}

export function captureActiveUserWrite(session: EffectSession | undefined, ownerIsCurrent: () => boolean): IActiveUserWrite {
  const authentication = session?.active ? session.registry.get(sessionAuthentication) : null;

  if (!session || !authentication) {
    throw new Error('The active user session is unavailable');
  }

  const isCurrent = () => session.active && session.registry.get(sessionAuthentication) === authentication && ownerIsCurrent();

  return {
    isCurrent,
    run: (operation, onDispatch) =>
      Effect.runPromise(
        session.run(
          operation.pipe(
            Effect.provide(authentication),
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
      ),
  };
}
