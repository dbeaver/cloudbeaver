/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { DatabaseDriver } from '@cloudbeaver/core-sdk/effect/connections';
import { HashMap } from 'effect';
import { Atom } from 'effect/reactivity';

import { driverCatalogState } from '../state/driverCatalogState.js';

const emptyDriver = Atom.make(undefined);
const driverRows = Atom.make(get => {
  const catalog = get(driverCatalogState);

  return catalog ? get(catalog.snapshot).drivers : HashMap.empty();
});

export function useDriverSnapshot(driverId: string | null | undefined): DatabaseDriver | undefined {
  const session = useEffectSession();
  const catalog = useAtomValue(driverCatalogState);
  const driver = useAtomValue((driverId && session?.active && catalog?.driver(driverId)) || emptyDriver);

  return driver?.payload;
}

export function useDriverSnapshots(driverIds: readonly string[]): DatabaseDriver[] {
  const session = useEffectSession();
  const rows = useAtomValue(driverRows);

  return session?.active
    ? [...new Set(driverIds)].flatMap(id => {
        const row = HashMap.get(rows, id);

        return row._tag === 'Some' ? [row.value.payload] : [];
      })
    : [];
}
