/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ReactElement } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';
import type { INotification } from '@cloudbeaver/core-events';

import { NotificationsItem } from './NotificationsItem.js';

export function LegacyNotificationsItem({ notification }: { readonly notification: INotification<any> }): ReactElement {
  const commonDialogService = useService(CommonDialogService);

  return <NotificationsItem notification={notification} dialogs={commonDialogService} />;
}
