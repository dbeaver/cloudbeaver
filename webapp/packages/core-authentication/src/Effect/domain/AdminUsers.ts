/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { createUser, setUserCredentials } from '@cloudbeaver/core-sdk/effect/authentication';
import { Context, Data, Effect, Layer } from 'effect';

import { SubjectInventoryApi } from './SubjectInventoryApi.js';

export class UserWriteUnconfirmed extends Data.TaggedError('UserWriteUnconfirmed')<{
  readonly operation:
    'enableUser' | 'setUserAuthRole' | 'grantUserTeam' | 'revokeUserTeam' | 'deleteUser' | 'setUserCredentials' | 'deleteUserCredentials';
  readonly result: boolean | null;
}> {}

export class UserReadMismatch extends Data.TaggedError('UserReadMismatch')<{}> {}

function acknowledge(operation: UserWriteUnconfirmed['operation'], result: boolean | null) {
  return result === true ? Effect.void : Effect.fail(new UserWriteUnconfirmed({ operation, result }));
}

export class AdminUsers extends Context.Service<AdminUsers>()('cloudbeaver/AdminUsers', {
  make: Effect.map(SubjectInventoryApi, api => ({
    read: (userId: string) =>
      api
        .getAdminUserInfo({ userId })
        .pipe(Effect.flatMap(({ user }) => (user.userId === userId ? Effect.succeed(user) : Effect.fail(new UserReadMismatch())))),
    create: (input: createUser.Variables) => Effect.map(api.createUser(input), response => response.user),
    enable: (userId: string, enabled: boolean) =>
      api.enableUser({ userId, enabled }).pipe(Effect.flatMap(response => acknowledge('enableUser', response.enableUser))),
    setRole: (userId: string, authRole?: string) =>
      api.setUserAuthRole({ userId, authRole }).pipe(Effect.flatMap(response => acknowledge('setUserAuthRole', response.setUserAuthRole))),
    grantTeam: (userId: string, teamId: string) =>
      api.grantUserTeam({ userId, teamId }).pipe(Effect.flatMap(response => acknowledge('grantUserTeam', response.grantUserTeam))),
    revokeTeam: (userId: string, teamId: string) =>
      api.revokeUserTeam({ userId, teamId }).pipe(Effect.flatMap(response => acknowledge('revokeUserTeam', response.revokeUserTeam))),
    remove: (userId: string) => api.deleteUser({ userId }).pipe(Effect.flatMap(response => acknowledge('deleteUser', response.deleteUser))),
    setCredentials: (input: setUserCredentials.Variables) =>
      api.setUserCredentials(input).pipe(Effect.flatMap(response => acknowledge('setUserCredentials', response.setUserCredentials))),
    removeCredentials: (userId: string, providerId: string) =>
      api.deleteUserCredentials({ userId, providerId }).pipe(Effect.flatMap(response => acknowledge('deleteUserCredentials', response.result))),
  })),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
