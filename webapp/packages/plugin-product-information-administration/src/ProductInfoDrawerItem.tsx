/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdministrationItemDrawerComponent } from '@cloudbeaver/core-administration';
import { s, Translate, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { Tab, TabIcon, TabTitle } from '@cloudbeaver/core-ui';
import { useReleaseCatalog } from '@cloudbeaver/core-version';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';

import style from './ProductInfoDrawerItem.module.css';

export function createProductInfoDrawerItem(
  useDrawerStyles: (styleSource: typeof style) => typeof style = useS,
  useTranslation: typeof useTranslate = useTranslate,
): AdministrationItemDrawerComponent {
  return function ProductInfoDrawerItem({ item, onSelect, disabled }) {
    const styles = useDrawerStyles(style);
    const versionUpdateService = useService(VersionUpdateService);
    const { catalog } = useReleaseCatalog();
    const newVersionAvailable = versionUpdateService.isUpdateAvailable(catalog?.latest);
    const translate = useTranslation();

    return (
      <Tab
        title={translate(newVersionAvailable ? 'version_update_new_version_available' : undefined)}
        tabId={item.name}
        disabled={disabled}
        onOpen={() => onSelect(item.name)}
      >
        <TabIcon icon="/icons/plugin_product_information_info.svg" />
        <TabTitle>
          <Translate token="administration_settings_menu_title" />
        </TabTitle>
        {newVersionAvailable && <div className={s(styles, { icon: true })} />}
      </Tab>
    );
  };
}

export const ProductInfoDrawerItem = createProductInfoDrawerItem();
