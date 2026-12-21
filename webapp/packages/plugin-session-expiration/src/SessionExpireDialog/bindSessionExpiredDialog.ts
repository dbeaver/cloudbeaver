/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';

import { createSessionExpiredDialog, SessionExpiredDialog } from './SessionExpiredDialog.js';

export { SessionExpiredDialog };

export function bindSessionExpiredDialog(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  reload: () => void,
): DialogComponent<null, null> {
  const BoundDialog = createSessionExpiredDialog(() => reload);

  return function BoundSessionExpiredDialog(props) {
    return useEffectApplicationSessionOwner() === application ? createElement(BoundDialog, { ...props }) : null;
  };
}
