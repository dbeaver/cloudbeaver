/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class NavigationInvalidPage extends Data.TaggedError('NavigationInvalidPage')<{
  readonly parentPath: string;
  readonly offset: number;
  readonly limit: number;
  readonly field: 'offset' | 'limit';
}> {
  override get message(): string {
    return this.field === 'offset'
      ? `Invalid navigation offset ${this.offset}: expected a non-negative GraphQL Int.`
      : `Invalid navigation limit ${this.limit}: expected a positive GraphQL Int.`;
  }
}
