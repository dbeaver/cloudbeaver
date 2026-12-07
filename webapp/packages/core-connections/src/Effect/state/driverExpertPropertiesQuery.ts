/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { DriverPropertyInfo, GetDriverExpertPropertiesGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect, HashMap, Schema } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

import { toCompatibleProperty } from '../compatibility/toCompatibleDriver.js';
import { driverCatalogState } from './driverCatalogState.js';

const client = GraphQLClient.make(GetDriverExpertPropertiesGraphQLGroup);
const encodeProperty = Schema.encodeSync(DriverPropertyInfo);

const createQueries = (session: EffectSession) =>
  Atom.family((driverId: string) =>
    Atom.make(get => {
      const catalog = get(driverCatalogState);
      const revision = catalog && get(catalog.revision);
      const transport = get(sessionGraphQLTransport);
      const assertCurrent = () => {
        if (
          !session.active ||
          !catalog ||
          session.registry.get(driverCatalogState) !== catalog ||
          session.registry.get(catalog.revision) !== revision ||
          HashMap.has(session.registry.get(catalog.snapshot).tombstones, driverId) ||
          session.registry.get(sessionGraphQLTransport) !== transport
        ) {
          throw new Error(`Driver expert properties are no longer admitted (${driverId})`);
        }
      };

      return session.run(
        Effect.gen(function* loadDriverExpertProperties() {
          if (!transport) {
            return yield* Effect.fail(new Error('The driver expert properties session has no GraphQL transport'));
          }

          yield* Effect.try(assertCurrent);
          const { drivers } = yield* client.pipe(
            Effect.flatMap(api => api.getDriverExpertProperties({ driverId })),
            Effect.provide(transport.protocolLayer),
            Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
          );

          yield* Effect.try(assertCurrent);

          if (!drivers[0]) {
            return yield* Effect.fail(new Error(`Driver not found (${driverId})`));
          }

          return drivers[0].expertSettingsProperties.map(property => toCompatibleProperty(encodeProperty(property)));
        }),
      );
    }),
  );

const queries = new WeakMap<EffectSession, ReturnType<typeof createQueries>>();

export function driverExpertPropertiesQuery(session: EffectSession, driverId: string): ReturnType<ReturnType<typeof createQueries>> {
  let forDriver = queries.get(session);

  if (!forDriver) {
    forDriver = createQueries(session);
    queries.set(session, forDriver);
  }

  return forDriver(driverId);
}

export async function readDriverExpertProperties(session: EffectSession | undefined, driverId: string): Promise<IObjectPropertyInfo[]> {
  if (!session?.active) {
    throw new Error('The driver expert properties session is no longer active');
  }

  const query = driverExpertPropertiesQuery(session, driverId);
  const properties = await Effect.runPromise(
    session.run(
      Effect.gen(function* readDriverExpertPropertiesResult() {
        const result = yield* Atom.get(query);

        if (result._tag === 'Failure' && !result.waiting) {
          yield* Atom.refresh(query);
        }

        return yield* Atom.getResult(query, { suspendOnWaiting: true });
      }),
    ),
  );

  if (!session.active) {
    throw new Error('The driver expert properties session is no longer active');
  }

  return structuredClone(properties);
}
