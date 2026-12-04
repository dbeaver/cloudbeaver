/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { observer } from 'mobx-react-lite';

import {
  AdministrationPageContent,
  AdministrationPageHeader,
  AdministrationPageTitle,
  type AdministrationItemContentProps,
} from '@cloudbeaver/core-administration';
import { s, useResource, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import { VersionResource } from '@cloudbeaver/core-version';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';

import { VersionChecker } from './VersionChecker.js';
import { VersionSelector } from './VersionSelector.js';
import styles from './VersionUpdate.module.css';

export const VersionUpdate: TabContainerPanelComponent<AdministrationItemContentProps> = observer(function VersionUpdate() {
  const translate = useTranslate();
  const style = useS(styles);
  const versionUpdateService = useService(VersionUpdateService);
  const versionsLoader = useResource(VersionUpdate, VersionResource, CachedMapAllKey, {
    silent: true,
  });

  const GeneralInstructions = versionUpdateService.generalInstructionsGetter?.();
  const versions = versionUpdateService.availableVersions;

  return (
    <>
      <AdministrationPageHeader>
        <AdministrationPageTitle docLink={versionUpdateService.instructionLink ?? undefined}>
          {translate('plugin_version_update_administration_tab_title')}
        </AdministrationPageTitle>
      </AdministrationPageHeader>
      <AdministrationPageContent>
        {!versionsLoader.isLoaded() && !versionsLoader.isError() ? (
          <AdministrationLoadingStatus className={s(style, { content: true })}>
            <div className="tw:flex tw:min-h-[64px] tw:items-center tw:gap-4 tw:px-4">
              <AdministrationSkeleton className="tw:size-8 tw:shrink-0 tw:rounded-full" />
              <div className="tw:flex tw:flex-col tw:gap-2">
                <AdministrationSkeleton className="tw:h-4 tw:w-48" />
                <AdministrationSkeleton className="tw:h-3 tw:w-32" />
              </div>
            </div>
          </AdministrationLoadingStatus>
        ) : (
          <div className={s(style, { content: true })}>
            <VersionChecker />
            {versions.length > 0 && (
              <>
                {GeneralInstructions && <GeneralInstructions />}
                <VersionSelector versions={versions} />
              </>
            )}
          </div>
        )}
      </AdministrationPageContent>
    </>
  );
});
