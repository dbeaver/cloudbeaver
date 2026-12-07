/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomMount } from '@effect/atom-react';
import { useState } from 'react';

import { useExecutor } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NavTreeResource } from '@cloudbeaver/core-navigation-tree';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { Atom } from 'effect/reactivity';

export type ObjectTableSelection = Atom.Writable<ReadonlySet<string>>;

export function useObjectTableSelection(): ObjectTableSelection {
  const [selection] = useState(() => Atom.make<ReadonlySet<string>>(new Set<string>()));
  const session = useEffectSession();
  const navTreeResource = useService(NavTreeResource);

  useAtomMount(selection);
  useExecutor({
    executor: navTreeResource.onNodesDeleted,
    handlers: [
      function removeDeleted(key) {
        if (!session?.active) {
          return;
        }

        const deleted = typeof key === 'string' ? [key] : key;

        session.registry.update(selection, current => {
          if (!deleted.some(path => current.has(path))) {
            return current;
          }

          const next = new Set(current);

          for (const path of deleted) {
            next.delete(path);
          }

          return next;
        });
      },
    ],
  });

  return selection;
}
