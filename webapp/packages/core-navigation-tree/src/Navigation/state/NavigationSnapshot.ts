/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavNodeInfo } from '@cloudbeaver/core-sdk/effect/navigation';
import type { NavigationObjectRow } from '../domain/NavigationRead.js';

import { nodeId, type NavigationNodeRef, type NavigationQueryKey } from './NavigationKey.js';

export type NavigationField<A> = {
  readonly value: A;
  readonly ticket: number;
  readonly stale: boolean;
};

export type NavigationEntity = {
  readonly ref: NavigationNodeRef;
  readonly base: NavigationField<Omit<NavNodeInfo, 'nodeDetails' | 'filter'>> | null;
  readonly details: NavigationField<Exclude<NavNodeInfo['nodeDetails'], undefined>> | null;
  readonly filter: NavigationField<Exclude<NavNodeInfo['filter'], undefined>> | null;
  readonly fullName: NavigationField<string | null> | null;
  readonly parent: NavigationField<NavigationNodeRef | null> | null;
};

type ReadEvidence = {
  readonly ticket: number;
  readonly stale: boolean;
};

export type NavigationPage = ReadEvidence & {
  readonly key: Extract<NavigationQueryKey, { readonly _tag: 'Children' }>;
  readonly generation: number;
  readonly slots: readonly (NavigationNodeRef | null)[];
  readonly returnedCount: number;
  readonly endOffset: number | null;
  readonly objectRows?: readonly NavigationObjectRow[];
};

export type NavigationReadRecord =
  | NavigationPage
  | (ReadEvidence & {
      readonly key: Exclude<NavigationQueryKey, { readonly _tag: 'Children' }>;
      readonly ancestors: readonly NavigationNodeRef[];
      readonly objectRow?: NavigationObjectRow;
    });

export type NavigationSnapshot = {
  readonly entities: Readonly<Record<string, NavigationEntity>>;
  readonly reads: Readonly<Record<string, NavigationReadRecord>>;
};

export type NavigationReceipt = {
  readonly queryId: string;
  readonly ticket: number;
};

export function emptyNavigationSnapshot(): NavigationSnapshot {
  return Object.freeze({ entities: Object.freeze({}), reads: Object.freeze({}) });
}

export function emptyEntity(ref: NavigationNodeRef): NavigationEntity {
  return Object.freeze({ ref, base: null, details: null, filter: null, fullName: null, parent: null });
}

export function field<A>(value: A, ticket: number, previous: NavigationField<A> | null): NavigationField<A> {
  return previous !== null && previous.ticket > ticket ? previous : Object.freeze({ value, ticket, stale: false });
}

export function freezeNavigationValue<A>(value: A): A {
  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    return Object.freeze(value.map(item => freezeNavigationValue(item))) as A;
  }

  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, freezeNavigationValue(item)]))) as A;
}

export function recordRefs(record: NavigationReadRecord): readonly NavigationNodeRef[] {
  return 'slots' in record
    ? [record.key.node, ...record.slots.filter((ref): ref is NavigationNodeRef => ref !== null)]
    : [record.key.node, ...record.ancestors];
}

export function pruneNavigationSnapshot(
  snapshot: NavigationSnapshot,
  queries: ReadonlySet<string>,
  retainedEntities: ReadonlySet<string>,
): NavigationSnapshot {
  const reads = Object.fromEntries(Object.entries(snapshot.reads).filter(([id]) => queries.has(id)));
  const retained = new Set(retainedEntities);
  const pending = Object.values(reads).flatMap(record => recordRefs(record).map(nodeId));
  pending.push(...retained);

  while (pending.length) {
    const id = pending.pop()!;
    const parent = snapshot.entities[id]?.parent?.value;
    retained.add(id);

    if (parent && !retained.has(nodeId(parent))) {
      pending.push(nodeId(parent));
    }
  }

  const entities = Object.fromEntries(Object.entries(snapshot.entities).filter(([id]) => retained.has(id)));

  return Object.freeze({ reads: Object.freeze(reads), entities: Object.freeze(entities) });
}
