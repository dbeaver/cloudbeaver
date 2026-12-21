/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useMemo, useRef } from 'react';

import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import type { ConnectionFormService } from './ConnectionFormService.js';
import { ConnectionFormState } from './ConnectionFormState.js';

export function useConnectionFormState(
  form: ConnectionFormService,
  { projectId, connectionId }: IConnectionInfoParams,
  configure?: (state: ConnectionFormState) => void,
): ConnectionFormState {
  const session = useEffectSession();
  const mounted = useRef<ConnectionFormState | null>(null);
  const draft = useMemo(() => {
    const state = new ConnectionFormState(form, { projectId, connectionId, type: 'admin', availableDrivers: [], requiredNetworkHandlersIds: [] });

    if (session && session !== state.access.session) {
      throw new Error('Connection draft belongs to another session');
    }

    configure?.(state);

    return state;
  }, [form, session, projectId, connectionId, configure]);

  useEffect(() => {
    mounted.current = draft;
    const detach = draft.access.session.subscribeRetirement(() => void draft.dispose());

    return () => {
      detach();
      mounted.current = null;
      queueMicrotask(() => {
        if (mounted.current !== draft) {
          void draft.dispose();
        }
      });
    };
  }, [draft]);

  return draft;
}
