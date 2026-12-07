/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';

import type { NavigationIdentityRead } from '../domain/NavigationIdentity.js';
import type { NavigationSelection } from '../domain/NavigationRead.js';
import { nodeId, queryId, type NavigationNodeRef, type NavigationQueryKey } from './NavigationKey.js';
import {
  emptyEntity,
  field,
  freezeNavigationValue,
  type NavigationEntity,
  type NavigationReadRecord,
  type NavigationSnapshot,
} from './NavigationSnapshot.js';

export type NavigationReadPatch = {
  readonly nodes: readonly { readonly ref: NavigationNodeRef; readonly node: NavNodeInfo }[];
  readonly edges: readonly { readonly child: NavigationNodeRef; readonly parent: NavigationNodeRef | null }[];
  readonly record: NavigationReadRecord;
  readonly identity?: NavigationIdentityRead;
  readonly fullName?: { readonly ref: NavigationNodeRef; readonly value: string | null };
};

function mergeNode(entity: NavigationEntity, node: NavNodeInfo, selection: NavigationSelection, ticket: number): NavigationEntity {
  const { nodeDetails, filter, ...base } = node;
  return Object.freeze({
    ...entity,
    base: field(freezeNavigationValue(base), ticket, entity.base),
    details: selection.withDetails && nodeDetails !== undefined ? field(freezeNavigationValue(nodeDetails), ticket, entity.details) : entity.details,
    filter: selection.withFilters && filter !== undefined ? field(freezeNavigationValue(filter), ticket, entity.filter) : entity.filter,
  });
}

export function mergeNavigationRead(snapshot: NavigationSnapshot, key: NavigationQueryKey, patch: NavigationReadPatch): NavigationSnapshot {
  const entities = { ...snapshot.entities };
  const ticket = patch.record.ticket;

  for (const { ref, node } of patch.nodes) {
    const id = nodeId(ref);

    if (key._tag !== 'FullName') {
      entities[id] = mergeNode(entities[id] ?? emptyEntity(ref), node, key.selection, ticket);
    }
  }

  if (patch.fullName) {
    const { ref, value } = patch.fullName;
    const id = nodeId(ref);
    const entity = entities[id] ?? emptyEntity(ref);
    entities[id] = Object.freeze({ ...entity, fullName: field(value, ticket, entity.fullName) });
  }

  for (const { child, parent } of patch.edges) {
    const id = nodeId(child);
    const entity = entities[id] ?? emptyEntity(child);
    entities[id] = Object.freeze({ ...entity, parent: field(parent, ticket, entity.parent) });

    if (parent && !entities[nodeId(parent)]) {
      entities[nodeId(parent)] = emptyEntity(parent);
    }
  }

  const reads = Object.freeze({ ...snapshot.reads, [queryId(key)]: patch.record });

  return Object.freeze({ entities: Object.freeze(entities), reads });
}

export function hasNavigationCycle(snapshot: NavigationSnapshot): boolean {
  const complete = new Set<string>();

  for (const start of Object.keys(snapshot.entities)) {
    const visited = new Set<string>();
    let id: string | null = start;

    while (id !== null && !complete.has(id)) {
      if (visited.has(id)) {
        return true;
      }

      visited.add(id);
      const parent: NavigationNodeRef | null | undefined = snapshot.entities[id]?.parent?.value;
      id = parent ? nodeId(parent) : null;
    }

    for (const id of visited) {
      complete.add(id);
    }
  }

  return false;
}
