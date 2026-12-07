/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  AdministrationPageLayout,
  AdministrationPageNavigation,
  AdministrationTabList,
  type AdministrationItemContentComponent,
  type AdministrationItemContentProps,
} from '@cloudbeaver/core-administration';
import { useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { TranslateFn } from '@cloudbeaver/core-localization';
import { type ITabData, TabPanelList, TabsState } from '@cloudbeaver/core-ui';

import { ProductInfoNavigationService } from './ProductInfoNavigationService.js';
import { ProductInfoService } from './ProductInfoService.js';

export interface IProductInfoPageBinding {
  tabs: ProductInfoService['tabsContainer'];
  translate: TranslateFn;
  navigateToSub: (sub: string) => void;
}

export function createProductInfoPage(useBinding: () => IProductInfoPageBinding): AdministrationItemContentComponent {
  return observer<AdministrationItemContentProps>(function ProductInfoPage({ item, configurationWizard, sub }) {
    const { tabs, translate, navigateToSub } = useBinding();

    function openSub(data: ITabData<AdministrationItemContentProps>) {
      navigateToSub(data.tabId);
    }

    return (
      <AdministrationPageLayout>
        <TabsState currentTabId={sub?.name} item={item} configurationWizard={configurationWizard} container={tabs} lazy onChange={openSub}>
          <AdministrationPageNavigation>
            <AdministrationTabList aria-label={translate('administration_settings_menu_title')} />
          </AdministrationPageNavigation>
          <TabPanelList contents />
        </TabsState>
      </AdministrationPageLayout>
    );
  });
}

export function useLegacyProductInfoNavigation(): IProductInfoPageBinding['navigateToSub'] {
  const productInfoNavigationService = useService(ProductInfoNavigationService);

  return sub => productInfoNavigationService.navigateToSub({ sub });
}

export const ProductInfoPage = createProductInfoPage(function useLegacyProductInfoPage() {
  const tabs = useService(ProductInfoService).tabsContainer;
  const navigateToSub = useLegacyProductInfoNavigation();
  const translate = useTranslate();

  return { tabs, translate, navigateToSub };
});
