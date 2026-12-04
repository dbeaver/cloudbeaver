/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { Translate } from '@cloudbeaver/core-blocks';

import { AdministrationPageContent } from '../AdministrationPage/AdministrationPageContent.js';
import { AdministrationPageHeader } from '../AdministrationPage/AdministrationPageHeader.js';
import { AdministrationPageLayout } from '../AdministrationPage/AdministrationPageLayout.js';
import { AdministrationPageNavigation } from '../AdministrationPage/AdministrationPageNavigation.js';
import { AdministrationPageTitle } from '../AdministrationPage/AdministrationPageTitle.js';
import styles from './AdministrationPageSkeleton.module.css';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';

interface Props extends PropsWithChildren {
  titleToken?: string;
  docLink?: string;
  navigationSlot?: ReactNode;
  actionsSlot?: ReactNode;
}

export function AdministrationPageSkeleton({ titleToken, docLink, children, navigationSlot, actionsSlot }: Props): React.JSX.Element {
  return (
    <AdministrationPageLayout className={styles['page']}>
      <AdministrationPageHeader
        actionsSlot={
          actionsSlot ?? (
            <>
              <AdministrationSkeleton className="tw:h-8 tw:w-16" />
              <AdministrationSkeleton className="tw:h-8 tw:w-16" />
            </>
          )
        }
      >
        {titleToken ? (
          <AdministrationPageTitle docLink={docLink}>
            <Translate token={titleToken} />
          </AdministrationPageTitle>
        ) : (
          <AdministrationSkeleton className="tw:my-1 tw:h-7 tw:w-44 tw:max-w-full" />
        )}
      </AdministrationPageHeader>
      {navigationSlot && <AdministrationPageNavigation>{navigationSlot}</AdministrationPageNavigation>}
      <AdministrationPageContent>
        {children ?? (
          <AdministrationLoadingStatus className="tw:flex tw:flex-1 tw:min-h-0">
            <AdministrationSkeleton className="tw:flex-1" />
          </AdministrationLoadingStatus>
        )}
      </AdministrationPageContent>
    </AdministrationPageLayout>
  );
}
