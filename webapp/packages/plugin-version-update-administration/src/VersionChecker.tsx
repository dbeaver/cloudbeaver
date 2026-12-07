/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Cell, CellStyles, IconOrImage, SContext, type StyleRegistry, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { type IVersion, readFrontendVersion } from '@cloudbeaver/core-version';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';

import VersionCheckerCellStyles from './VersionCheckerCellStyles.module.css';

const registry: StyleRegistry = [
  [
    CellStyles,
    {
      mode: 'append',
      styles: [VersionCheckerCellStyles],
    },
  ],
];

export function createVersionChecker(
  useVersionUpdate: () => Pick<VersionUpdateService, 'isUpdateAvailable'>,
  useTranslation: typeof useTranslate = useTranslate,
): React.FC<{ latest: IVersion | undefined }> {
  return observer<{ latest: IVersion | undefined }>(function VersionChecker({ latest }) {
    const translate = useTranslation();
    const versionUpdateService = useVersionUpdate();
    const current = readFrontendVersion(true);
    const newVersionAvailable = versionUpdateService.isUpdateAvailable(latest);

    const icon = newVersionAvailable ? '/icons/preload/info_icon.svg' : '/icons/preload/success_icon.svg';
    const text = newVersionAvailable ? 'version_update_new_version_available' : 'version_update_version_is_up_to_date';
    const description =
      newVersionAvailable && latest ? `${translate('version_current')}: ${current}, ${translate('version_latest')}: ${latest.number}` : undefined;

    return (
      <SContext registry={registry}>
        <Cell before={<IconOrImage icon={icon} width={32} />} description={description} ripple={false} big>
          {translate(text)}
        </Cell>
      </SContext>
    );
  });
}

export const VersionChecker = createVersionChecker(() => useService(VersionUpdateService));
