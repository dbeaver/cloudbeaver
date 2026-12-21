/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';

import { ProductInfoDialog } from './ProductInfoDialog.js';

export function bindProductInfoDialog(application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>): DialogComponent<null> {
  return function BoundProductInfoDialog(props) {
    return useEffectApplicationSessionOwner() === application ? <ProductInfoDialog {...props} /> : null;
  };
}
