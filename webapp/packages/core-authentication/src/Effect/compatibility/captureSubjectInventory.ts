/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { Cause, Effect, Exit, type Context } from 'effect';

import { SubjectInventoryApi } from '../domain/SubjectInventoryApi.js';
import type { AdminUsers } from '../domain/AdminUsers.js';
import { subjectInventoryServices } from '../composition/subjectInventoryServices.js';

export class SubjectInventorySuperseded extends Error {}

export type SubjectInventoryOperation = {
  isCurrent(): boolean;
  assertCurrent(): void;
  run<A, E>(
    request: (api: Context.Service.Shape<typeof SubjectInventoryApi>) => Effect.Effect<A, E, SubjectInventoryApi | AdminUsers>,
    assertDispatch?: () => void,
    assertPublication?: () => void,
  ): Promise<A>;
};

export function captureSubjectInventory(session: EffectSession | undefined, ownsOperation: () => boolean): SubjectInventoryOperation {
  const transport = session?.active ? session.registry.get(sessionGraphQLTransport) : null;

  const services = session?.active ? session.registry.get(subjectInventoryServices) : null;

  if (!session || !transport || !services) {
    throw new SubjectInventorySuperseded('The subject inventory session is unavailable');
  }

  const isCurrent = () => session.active && ownsOperation() && session.registry.get(sessionGraphQLTransport) === transport;
  const assertCurrent = () => {
    if (!isCurrent()) {
      throw new SubjectInventorySuperseded('The subject inventory operation was superseded');
    }
  };

  return {
    isCurrent,
    assertCurrent,
    async run(request, assertDispatch, assertPublication) {
      assertCurrent();
      let refused: { cause: unknown } | undefined;
      const enter = () => {
        try {
          assertCurrent();
          assertDispatch?.();
        } catch (cause) {
          refused = { cause };
          throw cause;
        }
      };

      const result = await Effect.runPromiseExit(
        session.run(
          Effect.flatMap(SubjectInventoryApi, request).pipe(
            Effect.provideContext(services),
            Effect.provideService(GraphQLRequestAdmission, { enter }),
          ),
        ),
      );

      assertCurrent();
      assertPublication?.();

      if (refused) {
        throw refused.cause;
      }

      if (Exit.isFailure(result)) {
        throw Cause.squash(result.cause);
      }

      return result.value;
    },
  };
}
