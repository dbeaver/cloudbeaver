/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import type { IDatabaseDataSource } from './IDatabaseDataSource.js';
import type { IResultActionInputs, ResultActionKey } from './ResultActionFactory.js';

export type ResultActionFactories = ReadonlyMap<ResultActionKey, (inputs: IResultActionInputs) => unknown>;

interface IActionEntry {
  value?: unknown;
  ready: boolean;
  readonly dependents: Set<IActionEntry>;
}

export class ResultActionLifetime {
  private readonly entries = new Map<ResultActionKey, IActionEntry>();
  private readonly aliases = new Map<ResultActionKey, ResultActionKey>();
  private creating = 0;
  private retired = false;

  constructor(
    private readonly source: IDatabaseDataSource,
    private readonly factories: ResultActionFactories,
    private readonly select: (key: ResultActionKey) => ResultActionKey,
  ) {}

  get<T>(result: IDatabaseDataResult, key: ResultActionKey<T>): T {
    return this.acquire(result, key).value as T;
  }

  release(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;

    if (this.creating === 0) {
      this.disposeEntries();
    }
  }

  private disposeEntries(): void {
    const entries = Array.from(this.entries.values());
    this.entries.clear();
    this.aliases.clear();

    const visited = new Set<IActionEntry>();
    const disposed = new Set<unknown>();
    const failures: unknown[] = [];

    const dispose = (entry: IActionEntry) => {
      if (visited.has(entry) || !entry.ready) {
        return;
      }

      visited.add(entry);
      const owned = entry.value as { [Symbol.dispose]?: () => void; dispose?: () => void } | undefined;

      try {
        const release = owned?.[Symbol.dispose] ?? owned?.dispose;

        if (typeof release === 'function') {
          entry.dependents.forEach(dispose);

          if (disposed.has(owned)) {
            return;
          }

          disposed.add(owned);
          release.call(owned);
        }
      } catch (error) {
        failures.push(error);
      }
    };

    entries.forEach(dispose);

    if (failures.length > 0) {
      console.error(new AggregateError(failures, 'Result action disposal failed'));
    }
  }

  private acquire(result: IDatabaseDataResult, key: ResultActionKey): IActionEntry {
    if (this.retired) {
      throw new Error('Result actions have retired');
    }

    const implementation = this.aliases.get(key) ?? (this.factories.has(key) ? key : this.select(key));
    let entry = this.entries.get(implementation);

    if (entry && !entry.ready) {
      throw new Error(`Result action ${implementation.name} has a circular dependency`);
    }

    if (!entry) {
      const create = this.factories.get(implementation);

      if (!create) {
        throw new Error(`Result action ${implementation.name} has no factory`);
      }

      const pending: IActionEntry = { ready: false, dependents: new Set() };
      const dependencies = new Set<IActionEntry>();
      this.entries.set(implementation, pending);
      this.creating++;

      try {
        pending.value = create({
          source: this.source,
          result,
          action: <T>(dependency: ResultActionKey<T>): T => {
            if (pending.ready || this.entries.get(implementation) !== pending) {
              throw new Error('Result action dependencies are available only during construction');
            }

            const resolved = this.acquire(result, dependency);
            dependencies.add(resolved);

            return resolved.value as T;
          },
        });

        pending.ready = true;
        dependencies.forEach(dependency => dependency.dependents.add(pending));
        entry = pending;
      } catch (error) {
        this.entries.delete(implementation);
        throw error;
      } finally {
        this.creating--;

        if (this.retired && this.creating === 0) {
          this.disposeEntries();
        }
      }
    }

    if (this.retired) {
      throw new Error('Result actions retired during construction');
    }

    if (implementation !== key) {
      this.aliases.set(key, implementation);
    }

    return entry;
  }
}
