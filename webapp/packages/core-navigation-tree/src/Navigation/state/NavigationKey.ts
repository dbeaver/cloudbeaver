/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavigationNodeRef, NavigationPartitionKey } from '../domain/NavigationIdentity.js';
import type { NavigationSelection } from '../domain/NavigationRead.js';

export type { NavigationNodeRef, NavigationPartitionKey } from '../domain/NavigationIdentity.js';

export type NavigationQueryKey =
  | {
      readonly _tag: 'Children';
      readonly node: NavigationNodeRef;
      readonly offset: number;
      readonly limit: number;
      readonly selection: NavigationSelection;
      readonly withObjectProperties?: boolean;
    }
  | { readonly _tag: 'Node'; readonly node: NavigationNodeRef; readonly selection: NavigationSelection; readonly withObjectProperties?: boolean }
  | { readonly _tag: 'Ancestors'; readonly node: NavigationNodeRef; readonly selection: NavigationSelection }
  | { readonly _tag: 'FullName'; readonly node: NavigationNodeRef };

export function navigationPartition(key: NavigationPartitionKey): NavigationPartitionKey {
  const { sessionIncarnation, projectId, projectIncarnation, connectionId, connectionIncarnation } = key;

  if (
    !sessionIncarnation ||
    (projectId === null) !== (projectIncarnation === null) ||
    (connectionId === null) !== (connectionIncarnation === null) ||
    (connectionId !== null && projectId === null) ||
    [projectId, projectIncarnation, connectionId, connectionIncarnation].some(value => value !== null && !value)
  ) {
    throw new TypeError('Navigation identities require explicit matching incarnations');
  }

  return Object.freeze({ sessionIncarnation, projectId, projectIncarnation, connectionId, connectionIncarnation });
}

export function navigationNode(partition: NavigationPartitionKey, uri: string): NavigationNodeRef {
  if (!uri) {
    throw new TypeError('Navigation node URI must not be empty');
  }

  return Object.freeze({ partition: navigationPartition(partition), uri });
}

export function navigationQuery(key: NavigationQueryKey): NavigationQueryKey {
  const node = navigationNode(key.node.partition, key.node.uri);

  if (key._tag === 'FullName') {
    return Object.freeze({ _tag: key._tag, node });
  }

  const selection = Object.freeze({ withDetails: key.selection.withDetails === true, withFilters: key.selection.withFilters === true });

  if (key._tag === 'Children') {
    if (
      !Number.isInteger(key.offset) ||
      key.offset < 0 ||
      key.offset > 2 ** 31 - 1 ||
      !Number.isInteger(key.limit) ||
      key.limit <= 0 ||
      key.limit > 2 ** 31 - 1
    ) {
      throw new RangeError('Navigation pages require a nonnegative Int offset and a positive Int limit');
    }

    return Object.freeze({
      _tag: key._tag,
      node,
      selection,
      offset: key.offset,
      limit: key.limit,
      withObjectProperties: key.withObjectProperties === true,
    });
  }

  return key._tag === 'Node'
    ? Object.freeze({ _tag: key._tag, node, selection, withObjectProperties: key.withObjectProperties === true })
    : Object.freeze({ _tag: key._tag, node, selection });
}

export function partitionId(partition: NavigationPartitionKey): string {
  return JSON.stringify([
    partition.sessionIncarnation,
    partition.projectId,
    partition.projectIncarnation,
    partition.connectionId,
    partition.connectionIncarnation,
  ]);
}

export function nodeId(ref: NavigationNodeRef): string {
  return JSON.stringify([partitionId(ref.partition), ref.uri]);
}

export function queryId(key: NavigationQueryKey): string {
  return JSON.stringify([
    key._tag,
    nodeId(key.node),
    key._tag === 'Children' ? key.offset : null,
    key._tag === 'Children' ? key.limit : null,
    key._tag === 'FullName' ? null : key.selection.withDetails,
    key._tag === 'FullName' ? null : key.selection.withFilters,
    (key._tag === 'Children' || key._tag === 'Node') && key.withObjectProperties === true,
  ]);
}
