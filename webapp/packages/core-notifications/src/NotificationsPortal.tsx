/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore, type ReactElement } from 'react';

import { s, useSWithTheme } from '@cloudbeaver/core-blocks';
import type { INotification, NotificationService } from '@cloudbeaver/core-events';
import { Portal } from '@dbeaver/ui-kit';

import styles from './Notifications.module.css';

export interface INotificationsPortalProps {
  readonly notifications: Pick<NotificationService, 'subscribe' | 'getSnapshot'>;
  readonly theme: Parameters<typeof useSWithTheme>[0];
  readonly renderItem: (notification: INotification<any>) => ReactElement;
}

export function NotificationsPortal({ notifications, theme, renderItem }: INotificationsPortalProps): ReactElement {
  const style = useSWithTheme(theme, styles);
  const entries = useSyncExternalStore(notifications.subscribe, notifications.getSnapshot);

  return (
    <Portal>
      <div className={s(style, { notifications: true })} data-dialog-persistent-element data-dialog-persistent-notification>
        {Array.from(entries.values())
          .filter(notification => !notification.isSilent)
          .map(renderItem)}
      </div>
    </Portal>
  );
}
