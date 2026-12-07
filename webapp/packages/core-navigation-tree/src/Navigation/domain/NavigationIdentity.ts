/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';

export type NavigationPartitionKey = {
  readonly sessionIncarnation: string;
  readonly projectId: string | null;
  readonly projectIncarnation: string | null;
  readonly connectionId: string | null;
  readonly connectionIncarnation: string | null;
};

export type NavigationNodeRef = {
  readonly partition: NavigationPartitionKey;
  readonly uri: string;
};

export type NavigationIdentityRead = {
  readonly node: NavNodeInfo;
  readonly children: readonly NavNodeInfo[];
  readonly ancestors: readonly NavNodeInfo[] | null;
};

export type NavigationIdentityResolution = {
  readonly node: NavigationNodeRef;
  readonly children: readonly NavigationNodeRef[];
  readonly ancestors: readonly NavigationNodeRef[];
};

export type NavigationIdentityProof = (uri: string) =>
  | readonly {
      readonly ref: NavigationNodeRef;
      readonly node: NavNodeInfo;
    }[]
  | null;
