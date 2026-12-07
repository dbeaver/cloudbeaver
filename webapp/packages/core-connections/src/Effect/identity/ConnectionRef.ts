/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { sameProjectRef, type ProjectRef } from '@cloudbeaver/core-projects';

export type ConnectionRef = {
  readonly project: ProjectRef;
  readonly connectionId: string;
  readonly connectionIncarnation: string;
};

export type DatasourceNodeRef = {
  readonly connection: ConnectionRef;
  readonly uri: string;
};

export type ConnectionRetirement = {
  readonly connection: ConnectionRef;
  readonly reason: 'Closed' | 'Revoked' | 'Removed' | 'Replaced' | 'Reopened' | 'Reconnected' | 'ProjectRetired';
  readonly node: DatasourceNodeRef | null;
};

export type DatasourceNodeLookup =
  | { readonly _tag: 'Resolved'; readonly node: DatasourceNodeRef }
  | {
      readonly _tag: 'Unresolved';
      readonly project: ProjectRef;
      readonly uri: string;
      readonly reason: 'SessionClosed' | 'ProjectRetired' | 'UnknownNode';
    };

export function sameConnectionRef(left: ConnectionRef, right: ConnectionRef): boolean {
  return (
    sameProjectRef(left.project, right.project) &&
    left.connectionId === right.connectionId &&
    left.connectionIncarnation === right.connectionIncarnation
  );
}
