/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class ProjectSnapshotUnavailable extends Data.TaggedError('ProjectSnapshotUnavailable')<{
  readonly sessionIncarnation: string;
  readonly reason: 'MissingBindings' | 'MissingInputs' | 'AuthenticationRequired' | 'PublicAccessDisabled' | 'Retired' | 'Cleared' | 'Invalidated';
}> {}

export function isProjectAccessDenied(error: unknown): error is ProjectSnapshotUnavailable {
  return error instanceof ProjectSnapshotUnavailable && (error.reason === 'AuthenticationRequired' || error.reason === 'PublicAccessDisabled');
}
