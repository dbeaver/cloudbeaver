/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Cause, Data } from 'effect';
import type { GraphQLClientError } from 'effect/graphql';

import type { NavigationNodeRef } from '../NavigationIdentity.js';
import type { NavigationCommandIndeterminate } from './NavigationCommandIndeterminate.js';
import type { NavigationCommandRejected } from './NavigationCommandRejected.js';
import type { NavigationInvalidCommand } from './NavigationInvalidCommand.js';

export class NavigationSynchronizationFailed extends Data.TaggedError('NavigationSynchronizationFailed')<{
  readonly operation: 'SetFolderFilter';
  readonly node: NavigationNodeRef;
  readonly acknowledgement: true;
  readonly cause: Cause.Cause<
    GraphQLClientError.GraphQLClientError | NavigationCommandIndeterminate | NavigationCommandRejected | NavigationInvalidCommand
  > | null;
}> {
  override get message(): string {
    return 'The folder filter was acknowledged, but its required refresh failed; retry synchronization without replaying the write';
  }
}
