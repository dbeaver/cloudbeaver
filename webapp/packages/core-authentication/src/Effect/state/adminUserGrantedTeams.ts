/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { GraphQLRequestAdmission } from '@cloudbeaver/core-sdk/effect';
import { type getUserGrantedTeams, GetUserGrantedTeamsGraphQLGroup } from '@cloudbeaver/core-sdk/effect/authentication';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

import { userSelection } from './adminUserDetails.js';

export type AdminUserGrantedTeams = getUserGrantedTeams.Result['user']['grantedTeamsInfo'];
const client = GraphQLClient.make(GetUserGrantedTeamsGraphQLGroup);

export const adminUserGrantedTeams = userSelection((userId, owner) =>
  client.pipe(
    Effect.flatMap(api => api.getUserGrantedTeams({ userId })),
    Effect.provideService(GraphQLRequestAdmission, { enter: owner.enter }),
    Effect.provide(owner.transport.protocolLayer),
    Effect.map(({ user }) => user.grantedTeamsInfo),
  ),
);
