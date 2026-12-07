/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import {
  type ProductMetadataExpirySource,
  type ProductMetadataReader,
  useProductMetadataWith,
} from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';
import type { FC } from 'react';

import { createSSLDescription, SSLDescription } from './SSLDescription.js';

export function bindSSLDescription(provider: IServiceProvider, expiry: ProductMetadataExpirySource, access: ProductMetadataReader): FC {
  const BoundDescription = createSSLDescription(function useBoundProductInfo() {
    return useProductMetadataWith(access, expiry);
  });

  return function ProviderSSLDescription() {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundDescription /> : <SSLDescription />;
  };
}
