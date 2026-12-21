/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';

import {
  Button,
  s,
  SnackbarBody,
  SnackbarContent,
  SnackbarFooter,
  SnackbarStatus,
  SnackbarWrapper,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { ENotificationType, type NotificationComponentProps } from '@cloudbeaver/core-events';
import type { DataSynchronizationService } from '@cloudbeaver/core-root';
import { groupBy, objectValues } from '@cloudbeaver/core-utils';

import styles from './DataSynchronizationNotification.module.css';
import { DataSynchronizationNotificationMessages } from './DataSynchronizationNotificationMessages.js';

export function DataSynchronizationNotification({
  notification,
  source,
}: NotificationComponentProps<{ source: Pick<DataSynchronizationService, 'subscribe' | 'getSnapshot'> & { apply: () => void } }>): React.JSX.Element {
  const messages = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const translate = useTranslate();
  const groups = objectValues(groupBy(messages.slice(), message => message.label));
  const style = useS(styles);

  function applyChanges() {
    source.apply();
  }

  function ignoreChanges() {
    notification.close(false);
  }

  return (
    <SnackbarWrapper onClose={ignoreChanges}>
      <SnackbarStatus status={ENotificationType.Info} />
      <SnackbarContent>
        <SnackbarBody title={translate(notification.title)}>
          {notification.message && translate(notification.message)}
          <div className={s(style, { message: true })}>
            {groups.map(messages => (
              <DataSynchronizationNotificationMessages key={messages[0]!.label} messages={messages} />
            ))}
          </div>
        </SnackbarBody>
        <SnackbarFooter timestamp={notification.timestamp}>
          <Button type="button" variant="secondary" onClick={ignoreChanges}>
            {translate('ui_ignore')}
          </Button>
          <Button type="button" onClick={applyChanges}>
            {translate('ui_apply')}
          </Button>
        </SnackbarFooter>
      </SnackbarContent>
    </SnackbarWrapper>
  );
}
