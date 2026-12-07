/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Cause, Data } from 'effect';
import type { GraphQLClientError } from 'effect/graphql';

import type { NavigationCommandOperation } from '../NavigationCommandImpact.js';
import type { NavigationNodeRef } from '../NavigationIdentity.js';

export class NavigationCommandIndeterminate extends Data.TaggedError('NavigationCommandIndeterminate')<{
  readonly operation: NavigationCommandOperation;
  readonly nodes: readonly NavigationNodeRef[];
  readonly cause: Cause.Cause<GraphQLClientError.GraphQLClientError>;
}> {
  override get message(): string {
    return `Navigation command ${this.operation} may have taken effect; reconcile before submitting another write`;
  }
}
