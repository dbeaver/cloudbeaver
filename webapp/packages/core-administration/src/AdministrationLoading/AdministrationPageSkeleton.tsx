/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationPageContent } from '../AdministrationPage/AdministrationPageContent.js';
import { AdministrationPageHeader } from '../AdministrationPage/AdministrationPageHeader.js';
import { AdministrationPageLayout } from '../AdministrationPage/AdministrationPageLayout.js';
import styles from './AdministrationPageSkeleton.module.css';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';
import { AdministrationTableSkeleton } from './AdministrationTableSkeleton.js';

export function AdministrationPageSkeleton(): React.JSX.Element {
  return (
    <AdministrationPageLayout className={styles['page']}>
      <AdministrationPageHeader actionsSlot={<AdministrationSkeleton className="tw:h-9 tw:w-28" />}>
        <AdministrationSkeleton className="tw:my-1 tw:h-7 tw:w-44 tw:max-w-full" />
      </AdministrationPageHeader>
      <AdministrationPageContent>
        <AdministrationSkeleton className="tw:h-9 tw:w-full tw:max-w-sm tw:shrink-0" />
        <AdministrationTableSkeleton />
      </AdministrationPageContent>
    </AdministrationPageLayout>
  );
}
