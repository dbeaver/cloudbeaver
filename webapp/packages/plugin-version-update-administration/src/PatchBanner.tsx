/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useId } from 'react';

import { AdministrationScreenService } from '@cloudbeaver/core-administration';
import { Alert, Button, Icon, s, useResource, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import { VersionResource } from '@cloudbeaver/core-version';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';
import { ProductInfoService } from '@cloudbeaver/plugin-product-information-administration';
import { IconButton } from '@dbeaver/ui-kit';

import { PatchBannerService } from './PatchBannerService.js';
import styles from './PatchBanner.module.css';

export const PatchBanner = observer(function PatchBanner() {
  const translate = useTranslate();
  const style = useS(styles);
  const titleId = useId();
  const patchBannerService = useService(PatchBannerService);
  const versionUpdateService = useService(VersionUpdateService);
  const administrationScreenService = useService(AdministrationScreenService);
  useResource(PatchBanner, VersionResource, CachedMapAllKey, { silent: true });

  const title = translate('plugin_version_update_administration_patch_title');
  const description = translate('plugin_version_update_administration_patch_description');
  const version = versionUpdateService.latestPatch?.number;

  if (!patchBannerService.visible) {
    return null;
  }

  return (
    <Alert
      className={s(style, { banner: true })}
      title={
        <span id={titleId}>
          {title}
          <span className={s(style, { version: true })}>{version}</span>
        </span>
      }
      actionsSlot={
        <>
          <Button
            size="small"
            variant="secondary"
            aria-describedby={titleId}
            onClick={() => administrationScreenService.navigateToItemSub(ProductInfoService.PAGE_NAME, 'version-update', version)}
          >
            {translate('plugin_version_update_administration_patch_details')}
          </Button>
          <IconButton
            size="medium"
            aria-label={translate('plugin_version_update_administration_patch_dismiss')}
            title={translate('plugin_version_update_administration_patch_dismiss')}
            onClick={patchBannerService.dismiss}
          >
            <span aria-hidden="true">
              <Icon name="cross" className="tw:size-4" />
            </span>
          </IconButton>
        </>
      }
    >
      <p className="tw:m-0">{description}</p>
    </Alert>
  );
});
