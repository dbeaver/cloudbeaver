/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { graphql } from 'msw/graphql';

export function createGQLEndpoint(): ReturnType<typeof graphql.link> {
  return graphql.link('http://localhost:3000/api/gql');
}
