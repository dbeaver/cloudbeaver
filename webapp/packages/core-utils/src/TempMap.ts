/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, createAtom, makeObservable, observable, untracked } from 'mobx';

import { cacheValue, type ICachedValueObject } from './cacheValue.js';
import { combineITerableIterators } from './combineITerableIterators.js';

export class TempMap<TKey, TValue> implements Map<TKey, TValue> {
  get size(): number {
    return Array.from(this.keys()).length;
  }

  [Symbol.iterator](): ArrayIterator<[TKey, TValue]> {
    return this.entries();
  }

  get [Symbol.toStringTag](): string {
    return 'TempMap';
  }

  private readonly deleted: Map<TKey, boolean>;
  private readonly temp: Map<TKey, TValue>;
  private flushTask: ReturnType<typeof setTimeout> | null;
  private readonly keysTemp: ICachedValueObject<TKey[]>;
  private readonly valuesTemp: ICachedValueObject<TValue[]>;
  private readonly entriesTemp: ICachedValueObject<[TKey, TValue][]>;
  private readonly iteration = createAtom('TempMap iteration');

  constructor(
    private readonly target: Map<TKey, TValue>,
    private readonly onSync?: () => void,
  ) {
    this.temp = new Map();
    this.flushTask = null;
    this.deleted = new Map();
    this.keysTemp = cacheValue();
    this.entriesTemp = cacheValue();
    this.valuesTemp = cacheValue();

    makeObservable<this, 'deleted' | 'scheduleFlush'>(this, {
      deleted: observable.shallow,
      scheduleFlush: action,
    });
  }

  isDeleted(key: TKey): boolean {
    return this.deleted.get(key) || false;
  }

  /**
   * This function will not call clear on target map
   */
  clear(): void {
    if (this.flushTask) {
      clearTimeout(this.flushTask);
      this.flushTask = null;
    }

    this.deleted.clear();
    this.temp.clear();
    this.invalidateIteration();
  }

  delete(key: TKey): boolean {
    this.temp.delete(key);
    this.deleted.set(key, true);
    this.scheduleFlush();

    return this.has(key);
  }

  forEach(callbackfn: (value: TValue, key: TKey, map: Map<TKey, TValue>) => void, thisArg?: unknown): void {
    for (const [key, value] of this.entries()) {
      if (this.isDeleted(key)) {
        continue;
      }

      callbackfn.call(thisArg, value, key, this);
    }
  }

  get(key: TKey): TValue | undefined {
    const getTargetMobxSub = this.target.get(key);

    if (this.isDeleted(key)) {
      return undefined;
    }

    if (this.temp.has(key)) {
      return this.temp.get(key);
    }

    return getTargetMobxSub;
  }

  has(key: TKey): boolean {
    const hasTargetMobxSub = this.target.has(key);

    if (this.isDeleted(key)) {
      return false;
    }

    return this.temp.has(key) || hasTargetMobxSub;
  }

  set(key: TKey, value: TValue): this {
    this.temp.set(key, value);

    this.deleted.delete(key);

    this.scheduleFlush();

    return this;
  }

  entries(): ArrayIterator<[TKey, TValue]> {
    this.iteration.reportObserved();
    return this.entriesTemp.value(() => untracked(() => Array.from(this.keys(), key => [key, this.get(key)!] as [TKey, TValue]))).values();
  }

  keys(): ArrayIterator<TKey> {
    this.iteration.reportObserved();
    return this.keysTemp
      .value(() =>
        untracked(() => Array.from(new Set(combineITerableIterators(this.target.keys(), this.temp.keys()))).filter(key => !this.isDeleted(key))),
      )
      .values();
  }

  values(): ArrayIterator<TValue> {
    this.iteration.reportObserved();
    return this.valuesTemp.value(() => untracked(() => Array.from(this.keys(), key => this.get(key)!))).values();
  }

  private invalidateIteration(): void {
    const observed = !this.keysTemp.invalid || !this.valuesTemp.invalid || !this.entriesTemp.invalid;
    this.keysTemp.invalidate();
    this.valuesTemp.invalidate();
    this.entriesTemp.invalidate();

    if (observed) {
      this.iteration.reportChanged();
    }
  }

  private scheduleFlush(): void {
    this.invalidateIteration();

    if (this.flushTask !== null) {
      return;
    }

    this.flushTask = setTimeout(
      action(() => {
        for (const [deleted] of this.deleted) {
          this.target.delete(deleted);
        }

        this.deleted.clear();

        for (const [key, value] of this.temp) {
          this.target.set(key, value);
        }

        this.onSync?.();
        this.temp.clear();
        this.invalidateIteration();

        this.flushTask = null;
      }),
      0,
    );
  }
}
