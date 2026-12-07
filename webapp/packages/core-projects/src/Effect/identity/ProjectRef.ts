/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export type ProjectRef = {
  readonly sessionIncarnation: string;
  readonly projectId: string;
  readonly projectIncarnation: string;
};

export type ProjectRetirement = {
  readonly project: ProjectRef;
  readonly reason: 'Closed' | 'Revoked' | 'Removed' | 'Replaced';
};

export function sameProjectRef(left: ProjectRef, right: ProjectRef): boolean {
  return (
    left.sessionIncarnation === right.sessionIncarnation && left.projectId === right.projectId && left.projectIncarnation === right.projectIncarnation
  );
}
