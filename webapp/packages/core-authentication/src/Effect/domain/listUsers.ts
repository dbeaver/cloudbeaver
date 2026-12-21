/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data, Effect } from 'effect';

import { SubjectInventoryApi } from './SubjectInventoryApi.js';

export type UsersPageInput = {
  readonly userIdMask?: string;
  readonly enabledState?: boolean;
  readonly offset: number;
  readonly limit: number;
};

export class UsersPageUnavailable extends Data.TaggedError('UsersPageUnavailable')<{ readonly reason: 'Access' | 'Superseded' | 'InvalidPage' }> {}

export const listUsers = Effect.fn('listUsers')(function* requestUserList({ offset, limit, userIdMask, enabledState }: UsersPageInput) {
  if (!Number.isInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit <= 0 || offset > 2147483647 || limit > 2147483647) {
    return yield* new UsersPageUnavailable({ reason: 'InvalidPage' });
  }

  const api = yield* SubjectInventoryApi;
  const { users } = yield* api.getUsersList({ page: { offset, limit }, filter: { userIdMask, enabledState } });

  return users;
});
