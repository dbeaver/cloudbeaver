/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtom } from '@effect/atom-react';
import { createDataContext } from '@cloudbeaver/core-data-context';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { Atom } from 'effect/reactivity';
import { useMemo } from 'react';

interface FullDdlOption {
  readonly enabled: boolean;
  readonly toggle: () => void;
}

export const DATA_CONTEXT_FULL_DDL = createDataContext<FullDdlOption>('ddl-full-option');

const enabledNodes = Atom.make<ReadonlySet<string>>(new Set<string>()).pipe(Atom.keepAlive);
const fullDdl = Atom.family((nodeId: string) =>
  Atom.writable(
    get => get(enabledNodes).has(nodeId),
    (ctx, enabled: boolean) => {
      const nodes = new Set(ctx.get(enabledNodes));

      if (enabled) {
        nodes.add(nodeId);
      } else {
        nodes.delete(nodeId);
      }

      ctx.set(enabledNodes, nodes);
    },
  ),
);

export function useFullDdl(nodeId: string): FullDdlOption {
  const session = useEffectSession();
  const [enabled, setEnabled] = useAtom(fullDdl(nodeId));

  return useMemo(
    () => ({
      enabled,
      toggle: () => {
        if (session?.active) {
          setEnabled(enabled => !enabled);
        }
      },
    }),
    [enabled, session, setEnabled],
  );
}
