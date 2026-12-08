/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, type ReactElement } from 'react';
import { useService } from '@cloudbeaver/core-di';
import { CommonDialogService } from '@cloudbeaver/core-dialogs';

import { useStyleTheme } from '../useS.js';
import { BoundDialogsPortal } from './BoundDialogsPortal.js';

export { BoundDialogsPortal, type IBoundDialogsPortalProps } from './BoundDialogsPortal.js';

export function DialogsPortal(): ReactElement {
  const theme = useStyleTheme();
  const commonDialogService = useService(CommonDialogService);

  return createElement(BoundDialogsPortal, { theme, dialogs: commonDialogService });
}
