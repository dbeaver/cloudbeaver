/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Atom } from 'effect/reactivity';

export type ConnectionListScope = { readonly kind: 'all' } | { readonly kind: 'active' | 'projects'; readonly projectIds: readonly string[] };

interface Coverage {
  readonly scope: ConnectionListScope;
  readonly fresh: boolean;
}

const snapshot = Atom.make<ReadonlyMap<string, Coverage>>(new Map()).pipe(Atom.keepAlive);

export function connectionListScopeKey(scope: ConnectionListScope): string {
  return JSON.stringify([scope.kind, 'projectIds' in scope ? scope.projectIds : []]);
}

export const connectionListCoverageSnapshot = Atom.family((scopeKey: string) => Atom.make(get => get(snapshot).get(scopeKey)));

export class ConnectionListCoverage {
  constructor(private readonly session: EffectSession) {}

  get(scope: ConnectionListScope): Coverage | undefined {
    return this.session.registry.get(snapshot).get(connectionListScopeKey(scope));
  }

  hasFreshLists(): boolean {
    return [...this.session.registry.get(snapshot).values()].some(record => record.fresh);
  }

  accept(scope: ConnectionListScope): void {
    const records = new Map(this.session.registry.get(snapshot));

    if (scope.kind === 'active') {
      for (const [id, receipt] of records) {
        if (receipt.scope.kind === 'active') {
          records.delete(id);
        }
      }
    }

    records.set(connectionListScopeKey(scope), { scope, fresh: true });
    this.session.registry.set(snapshot, records);
  }

  invalidate(affected: (scope: ConnectionListScope) => boolean): boolean {
    const before = this.session.registry.get(snapshot);
    const outdated = [...before].filter(([, receipt]) => receipt.fresh && affected(receipt.scope));

    if (!outdated.length) {
      return false;
    }

    const records = new Map(before);

    for (const [id, receipt] of outdated) {
      records.set(id, { ...receipt, fresh: false });
    }

    this.session.registry.set(snapshot, records);

    return true;
  }

  clear(): void {
    if (this.session.active) {
      this.session.registry.set(snapshot, new Map());
    }
  }
}
