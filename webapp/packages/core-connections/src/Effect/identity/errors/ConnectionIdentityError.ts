/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ProjectRef } from '@cloudbeaver/core-projects';
import { Data } from 'effect';

import type { ConnectionRef } from '../ConnectionRef.js';

export class ConnectionIdentityInvalid extends Data.TaggedError('ConnectionIdentityInvalid')<{
  readonly field: 'connectionId' | 'nodePath' | 'metadataIdentity';
}> {
  override get message(): string {
    return `Invalid connection identity input: ${this.field}.`;
  }
}

export class ConnectionIdentityUnavailable extends Data.TaggedError('ConnectionIdentityUnavailable')<{
  readonly project: ProjectRef;
  readonly connectionId: string | null;
  readonly reason: 'SessionClosed' | 'ProjectRetired' | 'NotAuthorized' | 'Retired' | 'ForeignSession';
}> {
  override get message(): string {
    return `Connection identity is unavailable (${this.reason}): ${this.connectionId}.`;
  }
}

export class DatasourceNodeConflict extends Data.TaggedError('DatasourceNodeConflict')<{
  readonly uri: string;
  readonly owner: ConnectionRef;
  readonly requested: ConnectionRef;
}> {
  override get message(): string {
    return `Datasource node is already owned by another connection: ${this.uri}.`;
  }
}
