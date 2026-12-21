/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback } from 'react';

import { copyToClipboard } from '@cloudbeaver/core-utils';

import { useSessionNotifications } from './Feedback/SessionFeedback.js';

export function useClipboard(): (value: string, notify?: boolean) => void {
  const notificationService = useSessionNotifications();

  const copy = useCallback(
    (value: string, notify = false) => {
      try {
        copyToClipboard(value);

        if (notify) {
          notificationService.logSuccess({ title: 'ui_copy_to_clipboard_copied' });
        }
      } catch (exception: any) {
        notificationService.logException(exception, 'ui_copy_to_clipboard_failed_to_copy');
      }
    },
    [notificationService],
  );

  return copy;
}
