/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import type { AdministrationItemContentComponent } from '@cloudbeaver/core-administration';
import { TranslationRenderContext, useTranslate } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { createProductInfoPage, type IProductInfoPageBinding, ProductInfoPage, useLegacyProductInfoNavigation } from './ProductInfoPage.js';

export function bindProductInfoPage(provider: IServiceProvider, tabs: IProductInfoPageBinding['tabs']): AdministrationItemContentComponent {
  const BoundPage = createProductInfoPage(function useBoundProductInfoPage() {
    const translation = useContext(TranslationRenderContext);
    const fallbackTranslate = useTranslate();
    const navigateToSub = useLegacyProductInfoNavigation();

    return { tabs, translate: translation?.provider === provider ? translation.source.translate : fallbackTranslate, navigateToSub };
  });

  return function ProviderProductInfoPage(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundPage {...props} /> : <ProductInfoPage {...props} />;
  };
}
