/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type getAiProfiles, GetAiProfilesGraphQLGroup } from '@cloudbeaver/core-sdk/effect';
import { Effect } from 'effect';
import { GraphQLClient } from 'effect/graphql';

export type AIProfileDescriptor = getAiProfiles.Result['profiles'][number];

export const readAIProfiles = Effect.flatMap(GraphQLClient.make(GetAiProfilesGraphQLGroup), client => client.getAiProfiles());
