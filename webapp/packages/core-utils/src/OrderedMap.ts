/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Equal } from 'effect';
import { AtomRef } from 'effect/reactivity';

export class OrderedMap<K, V> {
  private readonly entries = AtomRef.make<ReadonlyMap<K, V>>(new Map());
  readonly subscribe = (listener: () => void): (() => void) => this.entries.subscribe(listener);
  readonly getSnapshot = (): ReadonlyMap<K, V> => this.entries.value;

  get keys(): K[] {
    return Array.from(this.entries.value.keys());
  }

  get values(): V[] {
    return Array.from(this.entries.value.values());
  }

  constructor(private readonly toKey?: (val: V) => K) {}

  get(key: K): V | undefined {
    return this.entries.value.get(key);
  }

  has(key: K): boolean {
    return this.entries.value.has(key);
  }

  add(key: K, value: V): void {
    if (!this.has(key)) {
      this.publish(new Map(this.entries.value).set(key, value));
    }
  }

  addValue(value: V): void {
    if (!this.toKey) {
      throw Error('no toKey method');
    }

    this.add(this.toKey(value), value);
  }

  remove(key: K): void {
    if (!this.has(key)) {
      return;
    }

    const next = new Map(this.entries.value);
    next.delete(key);
    this.publish(next);
  }

  removeAll(): void {
    if (this.entries.value.size) {
      this.publish(new Map());
    }
  }

  bulkUpdate(values: V[]): void {
    const next = this.merge(new Map(this.entries.value), values);

    if (next.size !== this.entries.value.size) {
      this.publish(next);
    }
  }

  bulkRewrite(values: V[]): void {
    this.publish(this.merge(new Map(), values));
  }

  sort(comparator: (a: V, B: V) => number): void {
    this.publish(new Map([...this.entries.value].sort((a, b) => comparator(a[1], b[1]))));
  }

  private merge(next: Map<K, V>, values: V[]): Map<K, V> {
    if (!this.toKey) {
      throw Error('no toKey method');
    }

    for (const value of values) {
      const key = this.toKey(value);

      if (!next.has(key)) {
        next.set(key, value);
      }
    }

    return next;
  }

  private publish(next: Map<K, V>): void {
    // Order is significant, and values can contain opaque UI resources.
    this.entries.set(Equal.byReferenceUnsafe(next));
  }
}
