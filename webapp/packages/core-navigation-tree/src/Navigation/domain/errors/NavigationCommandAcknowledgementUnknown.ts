/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

import type { NavigationCommandOperation } from '../NavigationCommandImpact.js';

export class NavigationCommandAcknowledgementUnknown extends Data.TaggedError('NavigationCommandAcknowledgementUnknown')<{
  readonly operation: NavigationCommandOperation;
}> {
  override get message(): string {
    return `The server did not confirm ${this.operation}; check the refreshed navigator before trying again`;
  }
}
