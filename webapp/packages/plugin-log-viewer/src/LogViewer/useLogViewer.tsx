/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { AppAuthService } from '@cloudbeaver/core-authentication';
import { useService } from '@cloudbeaver/core-di';
import type { EffectSession } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';
import { Effect } from 'effect';
import { useContext, useEffect, useState } from 'react';

import { emptySessionLogSnapshot, SessionLogHistory, sessionLogSnapshot } from '../Effect/SessionLogHistory.js';
import type { ILogEntry } from './ILogEntry.js';
import { LogViewerService } from './LogViewerService.js';

export function useLogViewer() {
  const history = useService(SessionLogHistory);
  const logViewerService = useService(LogViewerService);
  const allowed = useService(AppAuthService).authenticated;
  const session = useEffectSession();
  const snapshot = useAtomValue(session?.active ? sessionLogSnapshot : emptySessionLogSnapshot);
  const errors = useContext(ErrorContext);
  const [selection, setSelection] = useState<{ session: EffectSession; epoch: number; item: ILogEntry }>();
  const selectedItem = allowed && selection && selection.session === session && selection.epoch === snapshot.epoch ? selection.item : null;

  useEffect(() => {
    if (!session?.active) {
      return;
    }

    const controller = new AbortController();
    const retained = Effect.scoped(Effect.andThen(history.retain(session, controller.signal), Effect.never));
    void Effect.runPromiseExit(session.run(retained), { signal: controller.signal });

    return () => controller.abort();
  }, [history, session]);

  useEffect(() => {
    if (snapshot.error) {
      errors?.catch(snapshot.error);
    }
  }, [errors, snapshot.error]);

  return {
    selectedItem,
    isActive: logViewerService.isActive,
    logItems: allowed ? snapshot.items : [],
    selectItem(item: ILogEntry | null) {
      setSelection(item && session?.active && item.id !== selectedItem?.id ? { item, session, epoch: snapshot.epoch } : undefined);
    },
    clearLog() {
      if (session?.active) {
        history.clear(session);
      }

      setSelection(undefined);
    },
  };
}
