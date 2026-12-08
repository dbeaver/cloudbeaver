/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, useCallback, useEffect, useRef } from 'react';

import { ActionIconButton } from '../../ActionIconButton.js';
import { useTranslate } from '../../localization/useTranslate.js';
import { s } from '../../s.js';
import { useS } from '../../useS.js';
import style from './SnackbarWrapper.module.css';

interface Props {
  closing?: boolean;
  persistent?: boolean;
  onClose?: () => void;
  className?: string;
}

export const SnackbarWrapper: React.FC<React.PropsWithChildren<Props>> = function SnackbarWrapper({
  closing = false,
  persistent,
  onClose,
  children,
  className,
}) {
  const translate = useTranslate();
  const styles = useS(style);
  const attachNotification = useSnackbarMount();

  return createElement(
    'div',
    {
      ref: attachNotification,
      tabIndex: 0,
      role: 'alert',
      'aria-live': 'assertive',
      'aria-atomic': 'true',
      className: s(styles, { notification: true, closing }, 'tw:shadow-medium', className),
    },
    children,
    !persistent &&
      onClose &&
      createElement(
        'div',
        { className: s(styles, { iconButton: true }) },
        createElement(ActionIconButton, { name: 'cross', viewBox: '0 0 16 16', 'aria-label': translate('ui_close'), onClick: onClose }),
      ),
  );
};

function useSnackbarMount(): React.RefCallback<HTMLDivElement> {
  const notificationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    notificationRef.current?.setAttribute('data-snackbar-mounted', '');
  }, []);

  return useCallback((element: HTMLDivElement | null) => {
    notificationRef.current = element;
  }, []);
}
