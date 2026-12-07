/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Atom } from 'effect/reactivity';
import { createAtom } from 'mobx';

export interface MetadataReceipt<A> {
  readonly value: A;
  readonly isCurrent: () => boolean;
}

type QueryState<A> = { receipt?: MetadataReceipt<A>; pending?: boolean; error?: Error };

/** Session-owned payload, with a passive MobX observation for the legacy loader interfaces. */
export class AiMetadataQuery<A> {
  private readonly state = Atom.make<QueryState<A>>({}).pipe(Atom.keepAlive);
  private readonly observe;
  private flight?: Promise<MetadataReceipt<A>>;
  private revision = 0;

  constructor(
    private readonly session: EffectSession,
    name: string,
  ) {
    let unsubscribe: (() => void) | undefined;
    this.observe = createAtom(
      name,
      () => {
        if (session.active) {
          unsubscribe = session.registry.subscribe(this.state, () => this.observe.reportChanged());
        }
      },
      () => {
        unsubscribe?.();
        unsubscribe = undefined;
      },
    );
  }

  get snapshot(): QueryState<A> {
    this.observe.reportObserved();
    return this.session.active ? this.session.registry.get(this.state) : {};
  }

  get current(): MetadataReceipt<A> | undefined {
    const receipt = this.snapshot.receipt;
    return receipt?.isCurrent() ? receipt : undefined;
  }

  load(read: () => Promise<MetadataReceipt<A>>, force: boolean, ownsRead: () => boolean): Promise<MetadataReceipt<A>> {
    const previous = this.current;

    if (this.flight) {
      return this.flight;
    }

    if (previous && !force) {
      return Promise.resolve(previous);
    }

    const revision = this.revision;
    const current = () => this.session.active && this.revision === revision;
    const flight = Promise.resolve()
      .then(read)
      .then(receipt => {
        if (!current() || !ownsRead() || !receipt.isCurrent()) {
          throw new Error('The AI metadata read was superseded');
        }

        this.accept(receipt);

        return receipt;
      })
      .catch((cause: unknown) => {
        if (current()) {
          this.session.registry.set(this.state, ownsRead() ? { error: cause instanceof Error ? cause : new Error(String(cause)) } : {});
        }

        throw cause;
      })
      .finally(() => {
        if (this.flight === flight) {
          this.flight = undefined;
        }
      });

    this.flight = flight;
    this.session.registry.set(this.state, { receipt: previous, pending: true });

    return flight;
  }

  accept(receipt: MetadataReceipt<A>): void {
    if (this.session.active) {
      this.session.registry.set(this.state, { receipt });
    }
  }

  invalidate(): void {
    this.revision++;
    this.flight = undefined;

    if (this.session.active) {
      this.session.registry.set(this.state, {});
    }
  }
}
