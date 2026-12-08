/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment, type ErrorInfo, type ReactNode } from 'react';

import { ENotificationType } from '@cloudbeaver/core-events';

import { AppRefreshButton } from './AppRefreshButton.js';
import style from './DisplayError.module.css';
import { s } from './s.js';
import { NotificationMark } from './Snackbars/NotificationMark.js';
import { useS } from './useS.js';

interface Props {
  root?: boolean;
  error?: Error;
  errorInfo?: ErrorInfo;
  className?: string;
  children?: ReactNode;
}

export const DisplayError = observer<Props>(function DisplayError({ root, children, error, errorInfo, className }) {
  const styles = useS(style);
  const stack = error?.stack;

  return createElement(
    'div',
    { role: 'alert', tabIndex: 0, className: s(styles, { error: true, root }, className) },
    createElement(
      'div',
      { className: s(styles, { errorInnerBlock: true }) },
      createElement(NotificationMark, { className: s(styles, { notificationMark: true }), type: ENotificationType.Error }),
      createElement('p', null, 'Something went wrong.'),
      root && createElement(AppRefreshButton),
      children,
      error &&
        createElement(
          'details',
          { className: s(styles, { details: true }) },
          createElement('summary', null, 'Details'),
          createElement(
            'p',
            null,
            stack ? createElement('code', null, stack) : error.toString(),
            errorInfo?.componentStack && createElement(Fragment, null, createElement('br'), createElement('code', null, errorInfo.componentStack)),
          ),
        ),
    ),
  );
});
