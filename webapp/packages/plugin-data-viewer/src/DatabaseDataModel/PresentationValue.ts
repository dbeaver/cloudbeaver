/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
export interface IPresentationObservation<T> {
  readonly getSnapshot: () => T;
  readonly subscribe: (listener: () => void) => () => void;
}

export class PresentationValue<T extends string | boolean | null> implements IPresentationObservation<T> {
  private readonly listeners = new Set<() => void>();

  constructor(private value: T) {}

  readonly getSnapshot = (): T => this.value;

  readonly subscribe = (listener: () => void): (() => void) => {
    const subscription = () => listener();
    this.listeners.add(subscription);

    return () => this.listeners.delete(subscription);
  };

  readonly set = (next: T): void => {
    if (this.value === next) {
      return;
    }

    this.value = next;

    for (const listener of [...this.listeners]) {
      if (this.listeners.has(listener)) {
        try {
          listener();
        } catch (error) {
          console.error(error);
        }
      }
    }
  };
}
