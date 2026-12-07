/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';
import {
  type ProductMetadataExpirySource,
  type ProductMetadataReader,
  useProductMetadataWith,
} from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';

import { createProductInfoDialog, ProductInfoDialog } from './ProductInfoDialog.js';

export function bindProductInfoDialog(
  provider: IServiceProvider,
  expiry: ProductMetadataExpirySource,
  access: ProductMetadataReader,
): DialogComponent<null> {
  const BoundDialog = createProductInfoDialog(function useBoundProductInfo() {
    return useProductMetadataWith(access, expiry);
  });

  return function BoundProductInfoDialog(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundDialog {...props} /> : <ProductInfoDialog {...props} />;
  };
}
