/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Suspense } from 'react';

import { AdministrationItemService, type IAdministrationItemRoute } from '@cloudbeaver/core-administration';
import { TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { TabPanel } from '@cloudbeaver/core-ui';

import { AdministrationPageSkeleton } from './AdministrationPageSkeleton.js';

interface Props {
  activeScreen: IAdministrationItemRoute | null;
  configurationWizard: boolean;
}

export const ItemContent = observer<Props>(function ItemContent({ activeScreen, configurationWizard }) {
  const translate = useTranslate();
  const administrationItemService = useService(AdministrationItemService);

  if (!activeScreen?.item) {
    return <TextPlaceholder>{translate('ui_page_not_found')}</TextPlaceholder>;
  }

  const item = administrationItemService.getItem(activeScreen.item, configurationWizard);

  if (!item) {
    return <TextPlaceholder>{translate('ui_page_not_found')}</TextPlaceholder>;
  }

  if (administrationItemService.itemActivating) {
    return <AdministrationPageSkeleton />;
  }

  const sub = activeScreen.sub ? administrationItemService.getItemSub(item, activeScreen.sub) : null;
  let content: React.ReactNode;

  if (sub) {
    const Component = sub.getComponent?.() ?? item.getContentComponent();
    content = <Component item={item} sub={sub} param={activeScreen.param} configurationWizard={configurationWizard} />;
  } else {
    const Component = item.getContentComponent();
    content = <Component item={item} configurationWizard={configurationWizard} />;
  }

  return (
    <TabPanel tabId={activeScreen.item} contents>
      <Suspense fallback={<AdministrationPageSkeleton />}>{content}</Suspense>
    </TabPanel>
  );
});
