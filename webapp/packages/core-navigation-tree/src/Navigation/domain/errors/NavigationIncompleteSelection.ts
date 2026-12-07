/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class NavigationIncompleteSelection extends Data.TaggedError('NavigationIncompleteSelection')<{
  readonly nodePath: string;
  readonly field: 'nodeDetails' | 'filter';
}> {
  override get message(): string {
    return `Navigation response for ${this.nodePath} omitted requested ${this.field}.`;
  }
}
