/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class NavigationReadDenied extends Data.TaggedError('NavigationReadDenied')<{
  readonly nodePath: string;
  readonly reason: 'AuthenticationRequired' | 'ConnectionRequired' | 'Interrupted' | 'PrerequisiteFailed';
  readonly cause?: unknown;
}> {}
