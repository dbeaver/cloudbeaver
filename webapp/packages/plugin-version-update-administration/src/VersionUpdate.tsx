/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useSyncExternalStore } from 'react';
import { observer } from 'mobx-react-lite';

import {
  AdministrationPageContent,
  AdministrationPageHeader,
  AdministrationPageTitle,
  type AdministrationItemContentProps,
} from '@cloudbeaver/core-administration';
import { ExceptionMessage, Loader, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import { useReleaseCatalog } from '@cloudbeaver/core-version';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';

import { VersionChecker } from './VersionChecker.js';
import { VersionSelector } from './VersionSelector.js';
import styles from './VersionUpdate.module.css';

export function createVersionUpdate(
  useVersionUpdate: () => Pick<VersionUpdateService, 'generalInstructionsGetter' | 'eligibleVersions' | 'subscribe' | 'getSnapshot'>,
  Checker: typeof VersionChecker = VersionChecker,
  Selector: typeof VersionSelector = VersionSelector,
  useTranslation: typeof useTranslate = useTranslate,
  useStyles: (styleSource: typeof styles) => typeof styles = useS,
): TabContainerPanelComponent<AdministrationItemContentProps> {
  return observer(function VersionUpdate() {
    const translate = useTranslation();
    const style = useStyles(styles);
    const versionUpdateService = useVersionUpdate();
    const instructionLink = useSyncExternalStore(versionUpdateService.subscribe, versionUpdateService.getSnapshot);
    const { catalog, loading, error, retry } = useReleaseCatalog();

    const GeneralInstructions = versionUpdateService.generalInstructionsGetter?.();
    const versions = catalog ? versionUpdateService.eligibleVersions(catalog.versions) : [];

    return (
      <>
        <AdministrationPageHeader>
          <AdministrationPageTitle docLink={instructionLink ?? undefined}>
            {translate('plugin_version_update_administration_tab_title')}
          </AdministrationPageTitle>
        </AdministrationPageHeader>
        <AdministrationPageContent>
          <div className={s(style, { content: true })}>
            {loading && <Loader inline />}
            {error && <ExceptionMessage exception={error} inline onRetry={retry} />}
            {catalog && <Checker latest={catalog.latest} />}
            {versions.length > 0 && (
              <>
                {GeneralInstructions && <GeneralInstructions />}
                <Selector versions={versions} latest={catalog?.latest?.number} />
              </>
            )}
          </div>
        </AdministrationPageContent>
      </>
    );
  });
}

export const VersionUpdate = createVersionUpdate(() => useService(VersionUpdateService));
