/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { AdministrationItemDrawerComponent } from '@cloudbeaver/core-administration';
import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { useSWithTheme } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import { createProductInfoDrawerItem, ProductInfoDrawerItem } from './ProductInfoDrawerItem.js';

export function bindProductInfoDrawerItem(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  translate: TranslateFn,
): AdministrationItemDrawerComponent {
  const BoundDrawer = createProductInfoDrawerItem(
    styles => useSWithTheme(useBoundShellTheme(), styles),
    () => translate,
  );

  return function ScopedProductInfoDrawerItem(props) {
    const owner = useEffectApplicationSessionOwner();
    const theme = useBoundShellTheme();

    if (owner !== application) {
      return null;
    }

    return theme ? <BoundDrawer {...props} /> : <ProductInfoDrawerItem {...props} />;
  };
}
