/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Cause } from 'effect';
import type { GraphQLClientError } from 'effect/graphql';

import type { NavigationNodeRef } from './NavigationIdentity.js';

export type NavigationCommandOperation = 'RefreshNode' | 'RefreshSubtree' | 'Rename' | 'Move' | 'Delete' | 'SetFolderFilter';

export type NavigationCommandSubject = {
  readonly node: NavigationNodeRef;
  readonly parent: NavigationNodeRef | null;
};

export type NavigationCommandEvidence =
  | { readonly _tag: 'Acknowledgement'; readonly value: boolean | number | string | null }
  | { readonly _tag: 'Failure'; readonly cause: Cause.Cause<GraphQLClientError.GraphQLClientError> };

export type NavigationCommandImpact =
  | {
      readonly _tag: 'Refreshed';
      readonly node: NavigationNodeRef;
      readonly breadth: 'Node' | 'Subtree';
      readonly acknowledgement: true;
    }
  | {
      readonly _tag: 'Renamed';
      readonly subject: NavigationCommandSubject;
      readonly newUri: string;
    }
  | {
      readonly _tag: 'Moved';
      readonly subjects: readonly NavigationCommandSubject[];
      readonly target: NavigationNodeRef;
      readonly acknowledgement: true;
    }
  | {
      readonly _tag: 'Deleted';
      readonly subject: NavigationCommandSubject;
      readonly acknowledgement: 1;
    }
  | {
      readonly _tag: 'FolderFilterSet';
      readonly node: NavigationNodeRef;
      readonly acknowledgement: true;
    }
  | {
      readonly _tag: 'Reconcile';
      readonly operation: NavigationCommandOperation;
      readonly nodes: readonly NavigationNodeRef[];
      readonly parents: readonly NavigationNodeRef[];
      readonly target: NavigationNodeRef | null;
      readonly evidence: NavigationCommandEvidence;
    };
