/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useS } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';

import style from './ConnectionForm.module.css';
import { ConnectionFormService } from './ConnectionFormService.js';
import { ConnectionFormView, type IConnectionFormComponentProps } from './ConnectionFormView.js';

export type { IConnectionFormComponentProps } from './ConnectionFormView.js';

export const ConnectionForm = observer<IConnectionFormComponentProps>(function ConnectionForm(props) {
  const connectionFormService = useService(ConnectionFormService);
  const styles = useS(style);
  const notificationService = useService(NotificationService);

  return <ConnectionFormView {...props} renderInputs={{ form: connectionFormService, notifications: notificationService, styles }} />;
});
