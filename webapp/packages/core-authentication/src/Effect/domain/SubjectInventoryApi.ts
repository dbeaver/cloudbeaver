/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import {
  createTeam,
  createUser,
  deleteTeam,
  deleteUser,
  deleteUserCredentials,
  enableUser,
  getAdminUserInfo,
  getTeamGrantedUsers,
  getTeamsList,
  getUsersList,
  grantUserTeam,
  revokeUserTeam,
  setUserAuthRole,
  setUserCredentials,
  updateTeam,
} from '@cloudbeaver/core-sdk/effect/authentication';
import { setSubjectPermissions } from '@cloudbeaver/core-sdk/effect/root';
import { Context, Layer } from 'effect';
import { GraphQLClient, GraphQLGroup } from 'effect/graphql';

export class SubjectInventoryApi extends Context.Service<SubjectInventoryApi>()('cloudbeaver/SubjectInventoryApi', {
  make: GraphQLClient.make(
    GraphQLGroup.make(
      createUser,
      deleteUser,
      enableUser,
      getAdminUserInfo,
      getUsersList,
      grantUserTeam,
      revokeUserTeam,
      setUserAuthRole,
      setUserCredentials,
      deleteUserCredentials,
      createTeam,
      deleteTeam,
      getTeamGrantedUsers,
      getTeamsList,
      setSubjectPermissions,
      updateTeam,
    ),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
