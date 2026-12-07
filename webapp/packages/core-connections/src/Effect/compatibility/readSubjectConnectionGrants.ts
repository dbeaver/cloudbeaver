/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { AdminConnectionGrantInfo, AdminSubjectType } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetSubjectConnectionAccessGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

const client = GraphQLClient.make(GetSubjectConnectionAccessGraphQLGroup);

export async function readSubjectConnectionGrants(
  session: EffectSession | undefined,
  subjectId: string,
  isCurrent: () => boolean,
): Promise<AdminConnectionGrantInfo[]> {
  const enter = () => {
    if (!session?.active || !isCurrent()) {
      throw new Error('The subject connection grant read was superseded');
    }
  };

  if (!session) {
    throw new Error('The subject connection grant session is unavailable');
  }

  const { grantInfo } = await Effect.runPromise(
    session.run(
      Effect.gen(function* readConnectionGrants() {
        yield* Effect.try(enter);
        const transport = yield* Atom.get(sessionGraphQLTransport);

        if (!transport) {
          return yield* Effect.fail(new Error('The subject connection grant session has no GraphQL transport'));
        }

        return yield* client.pipe(
          Effect.flatMap(api => api.getSubjectConnectionAccess({ subjectId })),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter }),
        );
      }),
    ),
  );

  enter();

  return grantInfo.map(grant => ({ ...grant, subjectType: grant.subjectType as AdminSubjectType }));
}
