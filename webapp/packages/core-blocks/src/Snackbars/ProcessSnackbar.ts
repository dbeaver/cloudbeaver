/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, useEffect, useState, useSyncExternalStore } from 'react';

import { ENotificationType, type INotificationProcessExtraProps, type NotificationComponent } from '@cloudbeaver/core-events';

import { Button } from '../Button.js';
import { useTranslate } from '../localization/useTranslate.js';
import { useActivationDelay } from '../useActivationDelay.js';
import { useErrorDetails } from '../useErrorDetails.js';
import { useStateDelay } from '../useStateDelay.js';
import { SnackbarBody } from './SnackbarMarkups/SnackbarBody.js';
import { SnackbarContent } from './SnackbarMarkups/SnackbarContent.js';
import { SnackbarFooter } from './SnackbarMarkups/SnackbarFooter.js';
import { SnackbarStatus } from './SnackbarMarkups/SnackbarStatus.js';
import { SnackbarWrapper } from './SnackbarMarkups/SnackbarWrapper.js';

export type ProcessSnackbarProps = INotificationProcessExtraProps & {
  closeDelay?: number;
  displayDelay?: number;
  onCancel?: () => void | Promise<void>;
};

const noSubscription = () => () => {};

export const ProcessSnackbar: NotificationComponent<ProcessSnackbarProps> = observer(function ProcessSnackbar({
  closeDelay = 3000,
  displayDelay = 750,
  notification,
  state,
  onCancel,
}) {
  const { error, title, message, status } = useSyncExternalStore(state!.subscribe ?? noSubscription, state!.getSnapshot ?? (() => state!));

  const translate = useTranslate();
  const details = useErrorDetails(error);
  const [delayState, setDelayState] = useState(false);
  const displayedReal = notification.state.deleteDelay === 0;
  const displayed = useStateDelay(delayState, displayDelay);

  useEffect(() => {
    if (displayedReal) {
      setDelayState(true);
    }
  }, [displayedReal]);

  useActivationDelay(status === ENotificationType.Success, closeDelay, notification.close);

  if (!displayed) {
    return null;
  }

  return createElement(
    SnackbarWrapper,
    { closing: !!notification.state.deleteDelay, persistent: status === ENotificationType.Loading, onClose: () => notification.close(false) },
    createElement(SnackbarStatus, { status }),
    createElement(
      SnackbarContent,
      null,
      createElement(SnackbarBody, { title: translate(title) }, message && translate(message)),
      createElement(
        SnackbarFooter,
        { timestamp: notification.timestamp },
        details.hasDetails &&
          createElement(
            Button,
            { type: 'button', variant: 'secondary', disabled: details.isOpen, onClick: details.open },
            translate('ui_errors_details'),
          ),
        onCancel && status === ENotificationType.Loading && createElement(Button, { onClick: onCancel }, translate('ui_processing_cancel')),
      ),
    ),
  );
});
