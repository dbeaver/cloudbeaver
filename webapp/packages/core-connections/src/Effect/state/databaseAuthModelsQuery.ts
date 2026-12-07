/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { serverConfigurationState } from '@cloudbeaver/core-root/ServerConfiguration/state/serverConfigurationState.js';
import type { ConditionType, IObjectPropertyInfo, ObjectPropertyLength } from '@cloudbeaver/core-sdk';
import { GraphQLRequestAdmission, sessionGraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import { GetAuthModelsGraphQLGroup } from '@cloudbeaver/core-sdk/effect/connections';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';
import { Atom } from 'effect/reactivity';

const client = GraphQLClient.make(GetAuthModelsGraphQLGroup);

export interface DatabaseAuthModel {
  readonly id: string;
  readonly displayName: string;
  readonly description?: string;
  readonly requiredAuth: string | null;
  readonly requiresLocalConfiguration: boolean | null;
  readonly properties: IObjectPropertyInfo[];
}

export const databaseAuthModelsQuery = Atom.family((session: EffectSession) =>
  Atom.make(get => {
    const configuration = get(serverConfigurationState);
    const revision = configuration && get(configuration.revision);
    const transport = get(sessionGraphQLTransport);
    const assertCurrent = () => {
      if (
        !session.active ||
        get.registry.get(serverConfigurationState) !== configuration ||
        (configuration && get.registry.get(configuration.revision) !== revision) ||
        get.registry.get(sessionGraphQLTransport) !== transport
      ) {
        throw new Error('The database auth model catalog is no longer current');
      }
    };

    return session.run(
      Effect.gen(function* readCatalog() {
        if (!transport) {
          return yield* Effect.fail(new Error('The database auth model session has no GraphQL transport'));
        }

        const { models } = yield* client.pipe(
          Effect.flatMap(api => api.getAuthModels()),
          Effect.provide(transport.protocolLayer),
          Effect.provideService(GraphQLRequestAdmission, { enter: assertCurrent }),
        );

        yield* Effect.try(assertCurrent);

        return new Map<string, DatabaseAuthModel>(
          models.map(model => [
            model.id,
            {
              id: model.id,
              displayName: model.displayName,
              description: model.description ?? undefined,
              requiredAuth: model.requiredAuth,
              requiresLocalConfiguration: model.requiresLocalConfiguration,
              properties: model.properties.map(property => ({
                ...property,
                length: property.length as ObjectPropertyLength,
                features: [...property.features],
                validValues: property.validValues && [...property.validValues],
                conditions: property.conditions?.map(condition => ({ ...condition, conditionType: condition.conditionType as ConditionType })),
              })),
            },
          ]),
        );
      }),
    );
  }).pipe(Atom.keepAlive),
);

export async function readDatabaseAuthModel(session: EffectSession | null | undefined, id: string): Promise<DatabaseAuthModel> {
  if (!session?.active) {
    throw new Error('The database auth model session is no longer active');
  }

  const query = databaseAuthModelsQuery(session);
  const models = await Effect.runPromise(
    session.run(
      Effect.gen(function* readModelCatalog() {
        const result = yield* Atom.get(query);

        // FormPart reloads can happen before a React catalog consumer is available for retry.
        if (result._tag === 'Failure' && !result.waiting) {
          yield* Atom.refresh(query);
        }

        return yield* Atom.getResult(query, { suspendOnWaiting: true });
      }),
    ),
  );

  if (!session.active) {
    throw new Error('The database auth model session is no longer active');
  }

  const model = models.get(id);

  if (!model) {
    throw new Error(`Database authentication model not found (${id})`);
  }

  return structuredClone(model);
}
