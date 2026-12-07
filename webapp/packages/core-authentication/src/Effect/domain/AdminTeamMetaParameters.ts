/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getAdminTeamMetaParameters, saveTeamMetaParameters } from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLClientError, GraphQLGroup } from 'effect/graphql';

export type AdminTeamMetaParameterValues = Record<string, unknown>;

export class AdminTeamMetaParametersRejected extends Error {
  constructor() {
    super('The server did not save the team metadata values');
  }
}

export class AdminTeamMetaParametersUnconfirmed extends Error {
  constructor(options?: ErrorOptions) {
    super('The previous team metadata save was not confirmed', options);
  }
}

export function isAdminTeamMetaParametersRejected(error: unknown): boolean {
  return (
    error instanceof AdminTeamMetaParametersRejected || (GraphQLClientError.isGraphQLClientError(error) && error.reason._tag === 'ResponseError')
  );
}

const client = GraphQLClient.make(GraphQLGroup.make(getAdminTeamMetaParameters, saveTeamMetaParameters));

export class AdminTeamMetaParameters extends Context.Service<AdminTeamMetaParameters>()('cloudbeaver/AdminTeamMetaParameters', {
  make: Effect.map(client, api => ({
    read: (teamId: string) =>
      Effect.gen(function* readAdminTeamMetaParameters() {
        if (!teamId) {
          return yield* Effect.fail(new Error('The team ID is missing'));
        }

        const { teams } = yield* api.getAdminTeamMetaParameters({ teamId });
        const team = teams[0];

        if (teams.length !== 1 || team?.teamId !== teamId) {
          return yield* Effect.fail(new Error(`Team ${teamId} not found`));
        }

        const values = team.metaParameters;

        if (values === null) {
          return {};
        }

        if (typeof values !== 'object' || Array.isArray(values)) {
          return yield* Effect.fail(new Error(`Invalid metadata values for team ${teamId}`));
        }

        return values as AdminTeamMetaParameterValues;
      }),
    replace: (teamId: string, parameters: AdminTeamMetaParameterValues) =>
      teamId
        ? Effect.flatMap(api.saveTeamMetaParameters({ teamId, parameters }), reply =>
            reply.setTeamMetaParameterValues ? Effect.void : Effect.fail(new AdminTeamMetaParametersRejected()),
          )
        : Effect.fail(new Error('The team ID is missing')),
  })),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
