/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AiFunction } from '@cloudbeaver/core-sdk';
import { GetAiFunctionsGraphQLGroup } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export const readAIFunctions = Effect.gen(function* readAIFunctions() {
  const client = yield* GraphQLClient.make(GetAiFunctionsGraphQLGroup);
  const { functions } = yield* client.getAiFunctions();

  return (functions ?? []).map<AiFunction>(func => ({ ...func, description: func.description ?? undefined, icon: func.icon ?? undefined }));
});
