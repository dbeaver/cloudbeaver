/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

import type { NavigationCommandOperation } from '../NavigationCommandImpact.js';

export class NavigationInvalidCommand extends Data.TaggedError('NavigationInvalidCommand')<{
  readonly operation: NavigationCommandOperation;
  readonly reason: 'InvalidIdentity' | 'UnavailableIdentity' | 'DifferentSessions' | 'RootRename' | 'MoveIntoSelf';
}> {
  override get message(): string {
    return `Invalid navigation command ${this.operation}: ${this.reason}`;
  }
}
