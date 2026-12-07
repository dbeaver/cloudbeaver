/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { RequestOptions } from 'graphql-request';

import type { CustomGraphQLClient } from '../CustomGraphQLClient.js';
import type { ConnectionConfigInput } from '../inputs/ConnectionConfigInput.js';
import {
  CreateConnectionDocument,
  GetConnectionDriverPropertiesDocument,
  TestConnectionDocument,
  UpdateConnectionDocument,
  type CreateConnectionMutation,
  type CreateConnectionMutationVariables,
  type GetConnectionDriverPropertiesQuery,
  type GetConnectionDriverPropertiesQueryVariables,
  type TestConnectionMutation,
  type TestConnectionMutationVariables,
  type UpdateConnectionMutation,
  type UpdateConnectionMutationVariables,
} from '../sdk.js';

type ConfigurationVariables<V> = Omit<V, 'config'> & { config: ConnectionConfigInput };
type RequestHeaders = RequestOptions['requestHeaders'];

export function connectionConfigurationExtension(client: CustomGraphQLClient) {
  return {
    createConnection(
      variables: ConfigurationVariables<CreateConnectionMutationVariables>,
      requestHeaders?: RequestHeaders,
      signal?: RequestInit['signal'],
    ): Promise<CreateConnectionMutation> {
      return client.request({ document: CreateConnectionDocument, variables, requestHeaders: { ...requestHeaders }, signal });
    },
    updateConnection(
      variables: ConfigurationVariables<UpdateConnectionMutationVariables>,
      requestHeaders?: RequestHeaders,
      signal?: RequestInit['signal'],
    ): Promise<UpdateConnectionMutation> {
      return client.request({ document: UpdateConnectionDocument, variables, requestHeaders: { ...requestHeaders }, signal });
    },
    testConnection(
      variables: ConfigurationVariables<TestConnectionMutationVariables>,
      requestHeaders?: RequestHeaders,
      signal?: RequestInit['signal'],
    ): Promise<TestConnectionMutation> {
      return client.request({ document: TestConnectionDocument, variables, requestHeaders: { ...requestHeaders }, signal });
    },
    getConnectionDriverProperties(
      variables: ConfigurationVariables<GetConnectionDriverPropertiesQueryVariables>,
      requestHeaders?: RequestHeaders,
      signal?: RequestInit['signal'],
    ): Promise<GetConnectionDriverPropertiesQuery> {
      return client.request({ document: GetConnectionDriverPropertiesDocument, variables, requestHeaders: { ...requestHeaders }, signal });
    },
  };
}
