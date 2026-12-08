/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, useCallback, useMemo } from 'react';

import type { DialogComponent } from '@cloudbeaver/core-dialogs';

import { Button } from '../Button.js';
import { CommonDialogBody } from '../CommonDialog/CommonDialog/CommonDialogBody.js';
import { CommonDialogFooter } from '../CommonDialog/CommonDialog/CommonDialogFooter.js';
import { CommonDialogHeader } from '../CommonDialog/CommonDialog/CommonDialogHeader.js';
import { CommonDialogWrapper } from '../CommonDialog/CommonDialog/CommonDialogWrapper.js';
import { useTranslate } from '../localization/useTranslate.js';
import { s } from '../s.js';
import { useClipboard } from '../useClipboard.js';
import { useS } from '../useS.js';
import style from './ErrorDetailsDialog.module.css';
import { DisplayErrorInfo } from './DisplayErrorInfo.js';
import { ErrorModel } from './ErrorModel.js';

export const ErrorDetailsDialog: DialogComponent<Error | string> = observer(function ErrorDetailsDialog(props) {
  const translate = useTranslate();
  const styles = useS(style);

  const error = useMemo(() => new ErrorModel({ error: props.payload }), [props.payload]);

  const copy = useClipboard();
  const copyHandler = useCallback(() => copy(error.textToCopy, true), [error, copy]);

  return createElement(
    CommonDialogWrapper,
    { size: 'large' },
    createElement(CommonDialogHeader, {
      title: 'core_eventsLog_dbeaverErrorDetails',
      icon: '/icons/preload/error_icon.svg',
      bigIcon: true,
      onReject: props.rejectDialog,
    }),
    createElement(
      CommonDialogBody,
      null,
      error.errors.map((error, id) =>
        createElement(
          'div',
          { key: id, className: s(styles, { errorInfoContainer: true }) },
          id > 0 && createElement('hr'),
          createElement(DisplayErrorInfo, { error }),
        ),
      ),
    ),
    createElement(
      CommonDialogFooter,
      { className: s(styles, { footer: true }) },
      error.textToCopy && createElement(Button, { type: 'button', variant: 'secondary', onClick: copyHandler }, translate('ui_copy_to_clipboard')),
      createElement(Button, { type: 'button', onClick: () => props.rejectDialog() }, translate('ui_close')),
    ),
  );
});
