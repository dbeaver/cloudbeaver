/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

import type { NavigationCommandOperation } from '../NavigationCommandImpact.js';
import type { NavigationNodeRef } from '../NavigationIdentity.js';

export class NavigationCommandRejected extends Data.TaggedError('NavigationCommandRejected')<{
  readonly operation: NavigationCommandOperation;
  readonly nodes: readonly NavigationNodeRef[];
  readonly acknowledgement: false;
}> {
  override get message(): string {
    return `Navigation command ${this.operation} was rejected`;
  }
}
