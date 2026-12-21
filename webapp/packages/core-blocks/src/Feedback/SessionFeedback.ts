/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createContext, useContext, useMemo } from 'react';

import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';
import type { NotificationService } from '@cloudbeaver/core-events';
import { useEffectApplicationSessionOwner, useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

type FeedbackOwner = NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>;
type Notice = 'logSuccess' | 'logInfo' | 'logError' | 'logException';
export type SessionNotifications = { [K in Notice]: (...args: Parameters<NotificationService[K]>) => void };
export type SessionDialogs = Pick<CommonDialogService, 'open' | 'rejectAll'>;

export const SessionFeedbackContext = createContext<{
  readonly application: FeedbackOwner;
  readonly notifications: SessionNotifications;
  readonly dialogs: Pick<CommonDialogService, 'open' | 'rejectDialog' | 'rejectAll'>;
} | null>(null);

export function useSessionNotifications(): SessionNotifications {
  const source = useContext(SessionFeedbackContext);
  const owner = useEffectApplicationSessionOwner();
  const session = useEffectSession();

  return useMemo(() => {
    const active = () => (source && owner === source.application && session?.active && owner.current === session ? source.notifications : undefined);
    return {
      logSuccess: (...args) => active()?.logSuccess(...args),
      logInfo: (...args) => active()?.logInfo(...args),
      logError: (...args) => active()?.logError(...args),
      logException: (...args) => active()?.logException(...args),
    };
  }, [source, owner, session]);
}

export function useSessionDialogs(): SessionDialogs {
  const source = useContext(SessionFeedbackContext);
  const owner = useEffectApplicationSessionOwner();
  const session = useEffectSession();

  return useMemo<SessionDialogs>(() => {
    const current = () => !!source && owner === source.application && session?.active && owner.current === session;
    return {
      async open(component, payload, options) {
        if (!source || !session || !current()) {
          return { status: DialogueStateResult.Rejected };
        }

        const dialog = source.dialogs.open(component, payload, options);
        const dismiss = () => source.dialogs.rejectDialog(dialog);
        const detach = session.subscribeRetirement(dismiss);

        try {
          if (!current()) {
            dismiss();
          }

          const result = await dialog;

          return current() ? result : { status: DialogueStateResult.Rejected };
        } finally {
          detach();
        }
      },
      rejectAll() {
        if (current()) {
          source?.dialogs.rejectAll();
        }
      },
    };
  }, [source, owner, session]);
}
