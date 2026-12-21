/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useBoundShellMenuBinding } from '@cloudbeaver/core-app';
import type { PlaceholderComponent } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { BoundTableHeaderMenu, TableHeaderMenu } from './TableHeaderMenu.js';
import type { ITableHeaderPlaceholderProps } from './TableHeaderService.js';

export function bindTableHeaderMenu(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
): PlaceholderComponent<ITableHeaderPlaceholderProps> {
  return function ScopedTableHeaderMenu(props) {
    const owner = useEffectApplicationSessionOwner();
    const binding = useBoundShellMenuBinding();

    if (owner !== application) {
      return null;
    }

    return binding?.loaderExpiry ? <BoundTableHeaderMenu {...props} binding={binding} /> : <TableHeaderMenu {...props} />;
  };
}
