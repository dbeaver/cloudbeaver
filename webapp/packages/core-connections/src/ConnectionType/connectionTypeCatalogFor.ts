/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { resourceKeyList } from '@cloudbeaver/core-resource';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';

import { type ConnectionInfoResource, createConnectionParam } from '../ConnectionInfoResource.js';
import { ConnectionTypeCatalog } from './ConnectionTypeCatalog.js';

const catalogs = new WeakMap<EffectSession, ConnectionTypeCatalog>();

export function connectionTypeCatalogFor(session: EffectSession, connections: ConnectionInfoResource): ConnectionTypeCatalog {
  let catalog = catalogs.get(session);

  if (!catalog) {
    catalog = new ConnectionTypeCatalog(session, ids => {
      const keys = connections.values.filter(connection => ids.has(connection.connectionType)).map(connection => createConnectionParam(connection));

      if (keys.length) {
        try {
          connections.markOutdated(resourceKeyList(keys));
        } catch (error) {
          console.error(error);
        }
      }
    });

    catalogs.set(session, catalog);
  }

  return catalog;
}
