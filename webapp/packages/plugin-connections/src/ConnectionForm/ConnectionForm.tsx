/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useS } from '@cloudbeaver/core-blocks';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import style from './ConnectionForm.module.css';
import { ConnectionFormView, type IConnectionFormComponentProps } from './ConnectionFormView.js';

export type { IConnectionFormComponentProps } from './ConnectionFormView.js';

export function ConnectionForm(props: IConnectionFormComponentProps): React.ReactElement | null {
  const styles = useS(style);
  const session = useEffectSession();
  const { formState } = props;

  if (!formState.current || (session && formState.access.session !== session)) {
    return null;
  }

  const form = formState.service;

  return <ConnectionFormView key={formState.id} {...props} renderInputs={{ form, notifications: form.inputs.notificationService, styles }} />;
}
