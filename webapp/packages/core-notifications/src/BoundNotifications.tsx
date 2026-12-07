/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ComponentProps, ReactElement } from 'react';

import { NotificationsItem } from './NotificationsItem/NotificationsItem.js';
import { NotificationsPortal, type INotificationsPortalProps } from './NotificationsPortal.js';

export interface IBoundNotificationsProps extends Omit<INotificationsPortalProps, 'renderItem'> {
  readonly dialogs: ComponentProps<typeof NotificationsItem>['dialogs'];
}

export function BoundNotifications({ notifications, theme, dialogs }: IBoundNotificationsProps): ReactElement {
  return (
    <NotificationsPortal
      notifications={notifications}
      theme={theme}
      renderItem={notification => <NotificationsItem key={notification.id} notification={notification} dialogs={dialogs} />}
    />
  );
}
