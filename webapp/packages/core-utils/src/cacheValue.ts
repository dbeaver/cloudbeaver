/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export interface ICachedValueObject<T> {
  readonly invalid: boolean;
  value(getter: () => T): T;
  invalidate(): void;
}

export function cacheValue<T>(): ICachedValueObject<T> {
  let entry: { value: T } | undefined;

  return {
    value(getter: () => T) {
      entry ??= { value: getter() };
      return entry.value;
    },
    get invalid() {
      return entry === undefined;
    },
    invalidate() {
      entry = undefined;
    },
  };
}
