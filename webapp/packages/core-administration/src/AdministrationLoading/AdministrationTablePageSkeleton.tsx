/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { AdministrationPageSkeleton } from './AdministrationPageSkeleton.js';
import { Skeleton } from '@dbeaver/ui-kit';
import { AdministrationTableActionsSkeleton } from './AdministrationTableActionsSkeleton.js';
import { AdministrationTableSkeleton } from './AdministrationTableSkeleton.js';

export interface IAdministrationTablePageSkeletonProps extends PropsWithChildren {
  titleToken: string;
  docLink?: string;
  createActionToken?: string;
  actionsSlot?: ReactNode;
  filterActionsSlot?: ReactNode;
}

export function AdministrationTablePageSkeleton({
  titleToken,
  docLink,
  createActionToken,
  actionsSlot = createActionToken && <AdministrationTableActionsSkeleton createActionToken={createActionToken} deleteAction />,
  filterActionsSlot,
  children,
}: IAdministrationTablePageSkeletonProps): React.JSX.Element {
  return (
    <AdministrationPageSkeleton titleToken={titleToken} docLink={docLink} actionsSlot={actionsSlot}>
      {children}
      <div aria-hidden="true" className="tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:gap-3">
        <Skeleton className="tw:h-8 tw:w-full tw:max-w-sm" />
        {filterActionsSlot}
        <Skeleton className="tw:ml-auto tw:h-8 tw:w-[30px]" />
      </div>
      <AdministrationTableSkeleton />
    </AdministrationPageSkeleton>
  );
}
