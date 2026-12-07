/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Cause, Data } from 'effect';
import type { GraphQLClientError } from 'effect/graphql';

import type { NavigationCommandSubject } from '../NavigationCommandImpact.js';
import type { NavigationDeleteOutcome } from '../NavigationCommands.js';
import type { NavigationCommandIndeterminate } from './NavigationCommandIndeterminate.js';
import type { NavigationInvalidCommand } from './NavigationInvalidCommand.js';

export class NavigationDeleteFailed extends Data.TaggedError('NavigationDeleteFailed')<{
  readonly completed: readonly NavigationDeleteOutcome[];
  readonly failed: NavigationCommandSubject;
  readonly outcome: 'Rejected' | 'Indeterminate';
  readonly remaining: readonly NavigationCommandSubject[];
  readonly cause: Cause.Cause<GraphQLClientError.GraphQLClientError | NavigationCommandIndeterminate | NavigationInvalidCommand>;
}> {
  override get message(): string {
    return `Sequential navigation deletion stopped after ${this.completed.length} responses: ${this.outcome}`;
  }
}
