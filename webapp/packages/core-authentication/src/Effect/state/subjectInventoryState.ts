/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Atom, type AtomRegistry } from 'effect/reactivity';

const empty = new Map<string, never>();

export type InventoryEntry<Row> = { readonly value: Row; readonly identity: object };
type InventoryEntries<Row> = ReadonlyMap<string, InventoryEntry<Row>>;

export function subjectInventoryRows<Row>(): Atom.Writable<InventoryEntries<Row>> {
  return Atom.make<InventoryEntries<Row>>(empty).pipe(Atom.keepAlive);
}

export function readInventoryRows<Row>(
  registry: AtomRegistry.AtomRegistry | undefined,
  rows: Atom.Atom<InventoryEntries<Row>>,
): InventoryEntries<Row> {
  return registry?.get(rows) ?? empty;
}
