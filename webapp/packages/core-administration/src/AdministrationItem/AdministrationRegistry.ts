/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { createAdministrationSelection, prepareAdministrationItem } from './administrationSelection.js';
import type { IAdministrationItem, IAdministrationItemOptions } from './IAdministrationItem.js';

export class AdministrationRegistry extends Context.Service<AdministrationRegistry>()('cloudbeaver/AdministrationRegistry', {
  make: Effect.gen(function* makeAdministrationRegistry() {
    const rows: IAdministrationItem[] = [];
    const listeners = new Set<() => void>();
    let active = true;

    function notify() {
      for (const listener of [...listeners]) {
        if (listeners.has(listener)) {
          listener();
        }
      }
    }

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;
        rows.length = 0;

        try {
          notify();
        } finally {
          listeners.clear();
        }
      }),
    );

    return {
      ...createAdministrationSelection(() => rows),
      getItems: () => rows.slice(),
      create: (options: IAdministrationItemOptions, prepareRow: (row: IAdministrationItem) => IAdministrationItem) => {
        if (!active) {
          throw new Error('Administration registrations have retired');
        }

        const row = prepareRow(prepareAdministrationItem(rows, options));
        rows.push(row);
        notify();

        return row;
      },
      remove: (row: IAdministrationItem) => {
        const index = rows.indexOf(row);

        if (index !== -1) {
          rows.splice(index, 1);
          notify();
        }
      },
      subscribe: (listener: () => void) => {
        if (!active) {
          return () => {};
        }

        const subscription = () => listener();
        listeners.add(subscription);

        return () => {
          listeners.delete(subscription);
        };
      },
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
