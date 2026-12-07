/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Data } from 'effect';

export class ProjectIdentityInvalid extends Data.TaggedError('ProjectIdentityInvalid')<{
  readonly field: 'sessionIncarnation' | 'projectId';
}> {
  override get message(): string {
    return `Project identity requires a nonempty ${this.field}.`;
  }
}

export class ProjectIdentityUnavailable extends Data.TaggedError('ProjectIdentityUnavailable')<{
  readonly sessionIncarnation: string;
  readonly projectId: string;
  readonly reason: 'SessionClosed' | 'NotAuthorized' | 'Retired' | 'ForeignSession';
}> {
  override get message(): string {
    return `Project identity is unavailable (${this.reason}): ${this.projectId}.`;
  }
}
