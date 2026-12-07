/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Effect } from 'effect';
import { Atom } from 'effect/reactivity';

import type { NavigationListingDirectory } from '../compatibility/NavigationListingDirectory.js';

import type { NavigationCommands } from '../domain/NavigationCommands.js';
import type { NavigationWriteLanes } from '../domain/NavigationWriteLanes.js';
import type { NavigationNodeRef, NavigationPartitionKey } from '../domain/NavigationIdentity.js';
import type { NavigationRead } from '../domain/NavigationRead.js';
import type { NavigationState } from './createNavigationState.js';

type ReadNode = ReturnType<NavigationRead['Service']['readNodeFresh']>;

export type NavigationBindings = {
  readonly state: NavigationState;
  readonly listings: NavigationListingDirectory;
  readonly root: NavigationNodeRef | null;
  readonly providerRootFor: (uri: string) => NavigationNodeRef | null;
  readonly writeLanes: NavigationWriteLanes['Service'];
  readonly commands: NavigationCommands['Service'];
  readonly read: NavigationRead['Service'];
  readonly readFilterFresh: (nodePath: string) => Effect.Effect<Effect.Success<ReadNode>['node']['filter'], Effect.Error<ReadNode>>;
  readonly projectPartition: (projectId: string) => NavigationPartitionKey | null;
};

export const navigationBindings = Atom.make<NavigationBindings | null>(null).pipe(Atom.keepAlive);
