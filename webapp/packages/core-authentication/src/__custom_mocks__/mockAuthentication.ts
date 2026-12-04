/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { graphql } from 'msw/graphql';

import { mockGetActiveUser } from './resolvers/mockGetActiveUser.js';

export function mockAuthentication(endpoint: ReturnType<typeof graphql.link>) {
  return [endpoint.query('getActiveUser', mockGetActiveUser)];
}
