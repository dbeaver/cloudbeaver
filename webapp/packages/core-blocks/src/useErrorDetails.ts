/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useState } from 'react';

import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import { DetailsError } from '@cloudbeaver/core-sdk';
import { errorOf, LoadingError } from '@cloudbeaver/core-utils';

import { ErrorDetailsDialog } from './ErrorDetailsDialog/ErrorDetailsDialog.js';
import { useSessionDialogs } from './Feedback/SessionFeedback.js';
import { useTranslate } from './localization/useTranslate.js';

interface IErrorDetailsHook {
  name?: string;
  message?: string;
  error: Error | string | null;
  details?: DetailsError;
  hasDetails: boolean;
  isOpen: boolean;
  open: () => Promise<void>;
  refresh?: () => void;
}

type HookType =
  | IErrorDetailsHook
  | ({
      name: string;
      error: Error;
    } & IErrorDetailsHook);

export function useErrorDetails(error: IErrorDetailsHook['error']): HookType {
  return useErrorDetailsWith(error, useSessionDialogs());
}

export function useErrorDetailsWith(error: IErrorDetailsHook['error'], dialogs: Pick<CommonDialogService, 'open'>): HookType {
  const translate = useTranslate();
  const [isOpen, setIsOpen] = useState(false);
  const details = errorOf(error, DetailsError);
  const loadingError = errorOf(error, LoadingError);

  const open = async () => {
    if (!error) {
      return;
    }

    try {
      setIsOpen(true);
      await dialogs.open(ErrorDetailsDialog, error);
    } finally {
      setIsOpen(false);
    }
  };

  const name = typeof error === 'string' ? translate('core_blocks_exception_message_error_message') : error?.name;
  const message = typeof error === 'string' ? error : error?.message;

  return {
    name,
    message,
    error,
    details,
    hasDetails: details?.hasDetails() ?? false,
    isOpen,
    open,
    refresh: loadingError?.refresh,
  };
}
