/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import type { INotificationExtraProps, NotificationComponent } from '@cloudbeaver/core-events';

import { Button } from '../Button.js';
import { useTranslate } from '../localization/useTranslate.js';
import { SnackbarBody } from './SnackbarMarkups/SnackbarBody.js';
import { SnackbarContent } from './SnackbarMarkups/SnackbarContent.js';
import { SnackbarFooter } from './SnackbarMarkups/SnackbarFooter.js';
import { SnackbarStatus } from './SnackbarMarkups/SnackbarStatus.js';
import { SnackbarWrapper } from './SnackbarMarkups/SnackbarWrapper.js';

export interface ActionSnackbarProps extends INotificationExtraProps {
  onAction: () => void;
  actionText: string;
}

export const ActionSnackbar: NotificationComponent<ActionSnackbarProps> = observer(function ActionSnackbar({ notification, onAction, actionText }) {
  const translate = useTranslate();

  return createElement(
    SnackbarWrapper,
    { persistent: notification.persistent, onClose: () => notification.close(false) },
    createElement(SnackbarStatus, { status: notification.type }),
    createElement(
      SnackbarContent,
      null,
      createElement(SnackbarBody, { title: translate(notification.title) }, notification.message && translate(notification.message)),
      createElement(
        SnackbarFooter,
        { timestamp: notification.timestamp },
        createElement(Button, { type: 'button', variant: 'secondary', onClick: onAction }, translate(actionText)),
      ),
    ),
  );
});
