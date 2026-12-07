/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type useAutoLoad, useAutoLoadWith } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { ProductMetadataExpirySource, ProductMetadataReader } from '@cloudbeaver/core-root/Effect/react/useProductMetadata.js';
import type { TabContainerTabComponent } from '@cloudbeaver/core-ui';
import type { IConnectionFormProps } from '@cloudbeaver/plugin-connections';

import { bindSSLDescription } from './bindSSLDescription.js';
import { createSSL } from './SSL.js';
import { createSSLPanel } from './SSLPanel.js';

export function bindSSLPanel(
  provider: IServiceProvider,
  expiry: ProductMetadataExpirySource,
  access: ProductMetadataReader,
): TabContainerTabComponent<IConnectionFormProps> {
  const Description = bindSSLDescription(provider, expiry, access);
  const sessionExpiry = {
    get expired() {
      return expiry.getExpiredSnapshot();
    },
  };

  const useBoundAutoLoad: typeof useAutoLoad = (...args) => useAutoLoadWith(sessionExpiry, ...args);
  const BoundPanel = createSSLPanel(Description, useBoundAutoLoad, createSSL(useBoundAutoLoad));
  const CompatibilityPanel = createSSLPanel(Description);

  return function ProviderSSLPanel(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundPanel {...props} /> : <CompatibilityPanel {...props} />;
  };
}
