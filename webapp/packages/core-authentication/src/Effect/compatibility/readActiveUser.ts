/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { UserInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';

import { sessionAuthentication } from '../composition/sessionAuthentication.js';
import { ActiveUser } from '../domain/ActiveUser.js';

export class ActiveUserReadSuperseded extends Error {}

export function captureActiveUserRead(
  session: EffectSession | undefined,
  attemptIsCurrent: () => boolean = () => true,
): {
  readonly isCurrent: () => boolean;
  readonly assertCurrent: () => void;
  readonly read: () => Promise<UserInfo | null>;
} {
  const authentication = session?.active ? session.registry.get(sessionAuthentication) : null;

  if (!session || !authentication) {
    throw new ActiveUserReadSuperseded('The active user session is unavailable');
  }

  const isCurrent = () => attemptIsCurrent() && session.active && session.registry.get(sessionAuthentication) === authentication;
  const assertCurrent = () => {
    if (!isCurrent()) {
      throw new ActiveUserReadSuperseded('The active user read was superseded');
    }
  };

  return {
    isCurrent,
    assertCurrent,
    async read() {
      const operation = Effect.flatMap(ActiveUser, user => user.readFresh()).pipe(
        Effect.provide(authentication),
        Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
      );

      try {
        const user = await Effect.runPromise(session.run(operation));
        assertCurrent();

        return structuredClone(user) as unknown as UserInfo | null;
      } catch (error) {
        assertCurrent();
        throw error;
      }
    },
  };
}
