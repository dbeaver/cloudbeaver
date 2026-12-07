/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { getAuthRoles, getTeamRoles, updateUserTeamRole } from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Effect, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export type RoleCatalogKind = 'auth' | 'team';

export class AdminRoles extends Context.Service<AdminRoles>()('cloudbeaver/AdminRoles', {
  make: Effect.map(GraphQLClient.make(GraphQLGroup.make(getAuthRoles, getTeamRoles, updateUserTeamRole)), client => ({
    read: (kind: RoleCatalogKind) => Effect.map(kind === 'auth' ? client.getAuthRoles() : client.getTeamRoles(), result => result.roles),
    assignTeamRole: (input: updateUserTeamRole.Variables) => Effect.map(client.updateUserTeamRole(input), result => result.result),
  })),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
