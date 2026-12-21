/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { Atom } from 'effect/reactivity';

import { invalidateConnectionInventory, connectionWork } from '../Effect/state/connectionInventory.js';
import { ConnectionTypeCatalog } from './ConnectionTypeCatalog.js';

const catalogs = Atom.family((session: EffectSession) =>
  Atom.make(
    () =>
      new ConnectionTypeCatalog(session, ids => {
        if (!session.active) {
          return;
        }

        const { registry } = session;
        const { rows } = registry.get(connectionWork(session));
        const keys = rows.entries.filter(([, row]) => ids.has(row.connectionType)).map(([key]) => key);

        if (keys.length) {
          invalidateConnectionInventory(session, { kind: 'exact', keys });
        }
      }),
  ).pipe(Atom.keepAlive),
);

export function connectionTypeCatalogFor(session: EffectSession): ConnectionTypeCatalog {
  if (!session.active) {
    throw new Error('The connection type session is no longer active');
  }

  return session.registry.get(catalogs(session));
}
