/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import type { AdministrationItemDrawerComponent } from '@cloudbeaver/core-administration';
import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { TranslationRenderContext, useSWithTheme } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import { createProductInfoDrawerItem, ProductInfoDrawerItem } from './ProductInfoDrawerItem.js';

export function bindProductInfoDrawerItem(provider: IServiceProvider): AdministrationItemDrawerComponent {
  function useRootTranslation(): TranslateFn {
    const translation = useContext(TranslationRenderContext);

    if (translation?.provider !== provider) {
      throw new Error('Product Information drawer translation provider does not match its registration');
    }

    return translation.source.translate;
  }

  const BoundDrawer = createProductInfoDrawerItem(styles => useSWithTheme(useBoundShellTheme(), styles), useRootTranslation);

  return function ProviderProductInfoDrawerItem(props) {
    const currentProvider = useCurrentServiceProvider();
    const translation = useContext(TranslationRenderContext);
    const theme = useBoundShellTheme();

    return currentProvider === provider && translation?.provider === provider && theme ? (
      <BoundDrawer {...props} />
    ) : (
      <ProductInfoDrawerItem {...props} />
    );
  };
}
