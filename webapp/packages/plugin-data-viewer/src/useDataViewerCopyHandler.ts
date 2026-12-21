/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type React from 'react';

import { useSessionNotifications } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { DataViewerService } from './DataViewerService.js';

type CopyEvent = ClipboardEvent | React.KeyboardEvent | React.ClipboardEvent;

export function useDataViewerCopyHandler(): (event?: CopyEvent) => boolean {
  const notificationService = useSessionNotifications();
  const dataViewerService = useService(DataViewerService);

  return function handleCopy(event?: CopyEvent): boolean {
    if (!dataViewerService.canCopyData) {
      event?.preventDefault();

      notificationService.logInfo({
        title: 'data_viewer_copy_not_allowed',
        message: 'data_viewer_copy_not_allowed_message',
      });
    }

    return !dataViewerService.canCopyData;
  };
}
