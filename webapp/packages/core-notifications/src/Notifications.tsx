/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ReactElement } from 'react';
import { useStyleTheme } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';

import { LegacyNotificationsItem } from './NotificationsItem/LegacyNotificationsItem.js';
import { NotificationsPortal } from './NotificationsPortal.js';

export { BoundNotifications, type IBoundNotificationsProps } from './BoundNotifications.js';

export function Notifications(): ReactElement {
  const notificationService = useService(NotificationService);
  const theme = useStyleTheme();

  return (
    <NotificationsPortal
      notifications={notificationService}
      theme={theme}
      renderItem={notification => <LegacyNotificationsItem key={notification.id} notification={notification} />}
    />
  );
}
