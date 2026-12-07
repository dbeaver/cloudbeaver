/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionExecutionContext } from '@cloudbeaver/core-connections';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Atom } from 'effect/reactivity';

export type TransactionCountAddress = {
  readonly projectId: string;
  readonly connectionId: string;
  readonly contextId: string;
};

export type TransactionCountTarget = TransactionCountAddress & {
  readonly identity: object;
};

export type TransactionCountSnapshot = {
  readonly count?: number;
  readonly error?: unknown;
};

interface ITransactionCountBinding {
  readonly getSnapshot: () => TransactionCountSnapshot | undefined;
  readonly subscribe: (listener: () => void) => () => void;
  readonly retry: (expected: TransactionCountSnapshot) => void;
  readonly read: () => Promise<number>;
  readonly invalidate: () => void;
}

interface Entry {
  readonly target: TransactionCountTarget;
  readonly listeners: Set<() => void>;
  leases: number;
  snapshot: TransactionCountSnapshot;
  fresh: boolean;
  revision: number;
  flight?: { readonly controller: AbortController; readonly result: Promise<number> };
}

export class SessionTransactionCounts {
  private readonly entries = new Map<object, Entry>();
  private releaseTopic?: () => void;
  private retired = false;

  constructor(
    private readonly session: EffectSession,
    private readonly isCurrent: () => boolean,
    private readonly resolve: (address: TransactionCountAddress) => TransactionCountTarget | undefined,
    private readonly fetchCount: (target: TransactionCountTarget, enter: () => void, signal: AbortSignal) => Promise<number>,
    private readonly acquireTopic: () => () => void,
  ) {}

  bind(transaction: ConnectionExecutionContext): ITransactionCountBinding | undefined {
    if (this.retired || !this.isCurrent()) {
      return undefined;
    }

    const context = transaction.context;
    const target = context && this.resolve({ projectId: context.projectId, connectionId: context.connectionId, contextId: context.id });

    if (!target || !transaction.matchesContextIdentity(this.session, target.identity)) {
      return undefined;
    }

    return {
      getSnapshot: () => this.getSnapshot(target),
      subscribe: listener => this.subscribe(target, listener),
      retry: expected => {
        if (this.getSnapshot(target) === expected) {
          this.invalidate(target);
        }
      },
      read: async () => {
        const count = await this.read(target);

        if (!this.current(target) || !transaction.matchesContextIdentity(this.session, target.identity)) {
          throw new Error('The transaction count context is no longer admitted');
        }

        return count;
      },
      invalidate: () => this.invalidate(target),
    };
  }

  private getSnapshot(target: TransactionCountTarget): TransactionCountSnapshot | undefined {
    return this.current(target) ? this.entries.get(target.identity)?.snapshot : undefined;
  }

  private subscribe(target: TransactionCountTarget, listener: () => void): () => void {
    if (!this.current(target)) {
      return () => {};
    }

    const { entry, release } = this.retain(target);
    entry.listeners.add(listener);

    if (entry.snapshot.error === undefined) {
      void this.load(entry).catch(() => {});
    }

    return () => {
      entry.listeners.delete(listener);
      release();
    };
  }

  private async read(target: TransactionCountTarget): Promise<number> {
    const { entry, release } = this.retain(target);

    try {
      if (!entry.flight) {
        entry.fresh = false;
      }

      for (;;) {
        await this.load(entry);
        this.assertAdmitted(entry);

        if (entry.fresh && entry.snapshot.count !== undefined) {
          return entry.snapshot.count;
        }
      }
    } finally {
      release();
    }
  }

  invalidate(target: TransactionCountTarget): void {
    const entry = this.entries.get(target.identity);

    if (entry && this.current(entry.target)) {
      entry.fresh = false;
      entry.revision++;

      if (entry.snapshot.error !== undefined) {
        this.publish(entry, { count: entry.snapshot.count });
      }

      void this.load(entry).catch(() => {});
    }
  }

  removeContexts(ids: readonly string[]): void {
    for (const entry of this.entries.values()) {
      if (ids.includes(entry.target.contextId) && !this.current(entry.target)) {
        this.remove(entry);
      }
    }
  }

  retire(): void {
    this.retired = true;

    for (const entry of this.entries.values()) {
      this.remove(entry);
    }
  }

  private retain(target: TransactionCountTarget) {
    if (!this.current(target)) {
      throw new Error('The transaction count context is no longer admitted');
    }

    let entry = this.entries.get(target.identity);

    if (!entry) {
      entry = { target, listeners: new Set(), leases: 0, snapshot: {}, fresh: false, revision: 0 };
      this.entries.set(target.identity, entry);

      try {
        this.releaseTopic ??= this.acquireTopic();
      } catch (error) {
        this.entries.delete(target.identity);
        throw error;
      }
    }

    const retained = entry;
    retained.leases++;

    return {
      entry: retained,
      release: () => {
        if (--retained.leases === 0 && this.entries.get(target.identity) === retained) {
          this.remove(retained);
        }
      },
    };
  }

  private load(entry: Entry): Promise<number> {
    if (entry.fresh && entry.snapshot.count !== undefined) {
      return Promise.resolve(entry.snapshot.count);
    }

    if (entry.flight) {
      return entry.flight.result;
    }

    const controller = new AbortController();
    let revision = entry.revision;
    const enter = () => {
      this.assertAdmitted(entry);

      if (entry.flight?.controller !== controller) {
        throw new Error('The transaction count read was superseded');
      }
    };

    const settle = (result: TransactionCountSnapshot): number | Promise<number> => {
      this.assertAdmitted(entry);

      entry.flight = undefined;

      if (entry.revision !== revision) {
        return this.load(entry);
      }

      if (result.count !== undefined) {
        entry.fresh = true;
        this.publish(entry, result);

        return result.count;
      }

      this.publish(entry, { count: entry.snapshot.count, error: result.error });
      throw result.error;
    };

    const result = Promise.resolve()
      .then(() => {
        enter();
        return this.fetchCount(
          entry.target,
          () => {
            enter();
            revision = entry.revision;
          },
          controller.signal,
        );
      })
      .then(
        count => settle({ count }),
        error => settle({ error }),
      );

    entry.flight = { controller, result };

    return result;
  }

  private current(target: TransactionCountTarget): boolean {
    return !this.retired && this.isCurrent() && this.resolve(target)?.identity === target.identity;
  }

  private assertAdmitted(entry: Entry): void {
    if (this.entries.get(entry.target.identity) !== entry || !this.current(entry.target)) {
      throw new Error('The transaction count context is no longer admitted');
    }
  }

  private publish(entry: Entry, snapshot: TransactionCountSnapshot): void {
    entry.snapshot = snapshot;

    for (const listener of entry.listeners) {
      listener();
    }
  }

  private remove(entry: Entry): void {
    this.entries.delete(entry.target.identity);
    entry.flight?.controller.abort();

    if (this.entries.size === 0) {
      const release = this.releaseTopic;
      this.releaseTopic = undefined;
      release?.();
    }

    this.publish(entry, {});
    entry.listeners.clear();
  }
}

export const sessionTransactionCounts = Atom.make<SessionTransactionCounts | null>(null).pipe(Atom.keepAlive);
