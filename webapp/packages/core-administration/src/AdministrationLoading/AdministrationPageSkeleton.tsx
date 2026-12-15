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
import { AdministrationPageTitle } from '../AdministrationPage/AdministrationPageTitle.js';
import { Skeleton } from '@dbeaver/ui-kit';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';

interface Props extends PropsWithChildren {
  titleToken?: string;
  docLink?: string;
  actionsSlot?: ReactNode;
}

export function AdministrationPageSkeleton({ titleToken, docLink, children, actionsSlot }: Props): React.JSX.Element {
  return (
    <>
      <AdministrationPageHeader actionsSlot={actionsSlot}>
        {titleToken ? (
          <AdministrationPageTitle docLink={docLink}>
            <Translate token={titleToken} />
          </AdministrationPageTitle>
        ) : (
          <Skeleton className="tw:my-[5px] tw:h-6 tw:w-44 tw:max-w-full" />
        )}
      </AdministrationPageHeader>
      <AdministrationPageContent>{children ?? <AdministrationLoadingStatus />}</AdministrationPageContent>
    </>
  );
}
