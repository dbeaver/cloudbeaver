/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { nodeId, type NavigationNodeRef, type NavigationQueryKey } from './NavigationKey.js';
import type { NavigationPage, NavigationSnapshot } from './NavigationSnapshot.js';

export type NavigationChildrenWindow = {
  readonly generation: number | null;
  readonly stale: boolean;
  readonly slots: readonly { readonly offset: number; readonly node: NavigationNodeRef | null }[];
  readonly display: readonly { readonly offset: number; readonly node: NavigationNodeRef }[];
  readonly contiguousOffset: number;
  readonly endOffset: number | null;
  readonly complete: boolean;
};

export function navigationChildrenWindow(
  snapshot: NavigationSnapshot,
  key: Extract<NavigationQueryKey, { readonly _tag: 'Children' }>,
): NavigationChildrenWindow {
  const pages = Object.values(snapshot.reads).filter(
    (record): record is NavigationPage =>
      'slots' in record &&
      nodeId(record.key.node) === nodeId(key.node) &&
      record.key.limit === key.limit &&
      record.key.selection.withDetails === key.selection.withDetails &&
      record.key.selection.withFilters === key.selection.withFilters &&
      Boolean(record.key.withObjectProperties) === Boolean(key.withObjectProperties),
  );

  return mergeNavigationPages(pages);
}

export function mergeNavigationPages(pages: readonly NavigationPage[]): NavigationChildrenWindow {
  const generation = pages.length ? Math.max(...pages.map(page => page.generation)) : null;
  const current = pages.filter(page => page.generation === generation).sort((a, b) => a.ticket - b.ticket);
  const slots = new Map<number, NavigationNodeRef | null>();
  let endOffset: number | null = null;

  for (const page of current) {
    if (page.endOffset !== null) {
      endOffset = endOffset === null ? page.endOffset : Math.min(endOffset, page.endOffset);

      for (const offset of slots.keys()) {
        if (offset >= endOffset) {
          slots.delete(offset);
        }
      }
    } else if (endOffset !== null && page.key.offset < endOffset && page.key.offset + page.returnedCount > endOffset) {
      endOffset = null;
    }

    for (let index = 0; index < page.slots.length; index++) {
      slots.set(page.key.offset + index, page.slots[index]!);
    }
  }

  const ordered = [...slots].filter(([offset]) => endOffset === null || offset < endOffset).sort(([a], [b]) => a - b);
  const seen = new Set<string>();
  const display: { readonly offset: number; readonly node: NavigationNodeRef }[] = [];

  for (const [offset, node] of ordered) {
    if (node !== null && !seen.has(nodeId(node))) {
      seen.add(nodeId(node));
      display.push(Object.freeze({ offset, node }));
    }
  }

  let contiguousOffset = 0;

  for (const [offset] of ordered) {
    if (offset !== contiguousOffset) {
      break;
    }

    contiguousOffset++;
  }

  return Object.freeze({
    generation,
    stale: current.some(page => page.stale),
    slots: Object.freeze(ordered.map(([offset, node]) => Object.freeze({ offset, node }))),
    display: Object.freeze(display),
    contiguousOffset,
    endOffset,
    complete: endOffset !== null && contiguousOffset === endOffset,
  });
}
