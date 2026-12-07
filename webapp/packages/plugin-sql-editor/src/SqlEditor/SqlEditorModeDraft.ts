/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IMetadataStore, MetadataValueGetter, schema } from '@cloudbeaver/core-utils';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { mutateSqlResultTabs, type SqlResultTabMutation } from '../SqlResultTabs/SqlResultTabMutation.js';

type ModeEntry = { readonly value: unknown } | null;

export class SqlEditorModeDraft implements IMetadataStore<string, unknown> {
  private readonly pending = new Map<string, ModeEntry>();
  private readonly listeners = new Set<() => void>();
  private flushTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly state: ISqlEditorTabState,
    private readonly entriesSource: ISqlEditorTabState['modeState'],
    private readonly mutate?: SqlResultTabMutation,
  ) {}

  readonly getSelected = (): string | undefined => this.state.currentModeId;

  readonly subscribeSelection = (listener: () => void): (() => void) => {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  };

  select(id: string): void {
    let changed = false;

    this.write(current => {
      if (current.currentModeId !== id) {
        current.currentModeId = id;
        changed = true;
      }
    });

    if (changed) {
      for (const listener of this.listeners) {
        listener();
      }
    }
  }

  get size(): number {
    return this.project().size;
  }

  get [Symbol.toStringTag](): string {
    return 'SqlEditorModeDraft';
  }

  [Symbol.iterator](): MapIterator<[string, unknown]> {
    return this.entries();
  }

  entries(): MapIterator<[string, unknown]> {
    return this.project().entries();
  }

  keys(): MapIterator<string> {
    return this.project().keys();
  }

  values(): MapIterator<unknown> {
    return this.project().values();
  }

  forEach(callback: (value: unknown, key: string, store: Map<string, unknown>) => void, thisArg?: unknown): void {
    this.project().forEach((value, key) => callback.call(thisArg, value, key, this));
  }

  has(key: string): boolean {
    return this.project().has(key);
  }

  get(key: string, defaultValue?: MetadataValueGetter<string, unknown>, validator?: schema.ZodObject): unknown {
    const data = this.project();
    const value = data.get(key);

    if (data.has(key) && (!validator || validator.safeParse(value).success)) {
      return value;
    }

    if (!defaultValue) {
      throw new Error('MetadataMap: defaultValue should be provided if defaultValueGetter not set');
    }

    const initial = defaultValue(key, this);
    this.set(key, initial);

    return initial;
  }

  set(key: string, value: unknown): this {
    this.pending.set(key, { value });
    this.scheduleFlush();

    return this;
  }

  delete(key: string): boolean {
    this.pending.set(key, null);
    this.scheduleFlush();

    return false;
  }

  clear(): void {
    clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    this.pending.clear();
    this.write(() => this.entriesSource.splice(0, this.entriesSource.length));
  }

  private project(): Map<string, unknown> {
    const result = new Map(this.entriesSource);

    for (const [key, entry] of this.pending) {
      if (entry === null) {
        result.delete(key);
      } else {
        result.set(key, entry.value);
      }
    }

    return result;
  }

  private scheduleFlush(): void {
    this.flushTimer ??= setTimeout(() => {
      this.flushTimer = undefined;
      const entries = this.project();
      this.pending.clear();
      this.write(() => this.entriesSource.splice(0, this.entriesSource.length, ...entries));
    }, 0);
  }

  private write(update: (state: ISqlEditorTabState) => void): void {
    mutateSqlResultTabs(this.state, this.mutate, current => {
      if (current === this.state && current.modeState === this.entriesSource) {
        update(current);
      }
    });
  }
}
