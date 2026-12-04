/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { AdministrationPageSkeleton } from './AdministrationPageSkeleton.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';
import { AdministrationTableActionsSkeleton } from './AdministrationTableActionsSkeleton.js';
import { AdministrationTableSkeleton } from './AdministrationTableSkeleton.js';

interface Props extends PropsWithChildren {
  titleToken: string;
  docLink?: string;
  createActionToken?: string;
  filterActionsSlot?: ReactNode;
}

export function AdministrationTablePageSkeleton({ titleToken, docLink, createActionToken, filterActionsSlot, children }: Props): React.JSX.Element {
  return (
    <AdministrationPageSkeleton
      titleToken={titleToken}
      docLink={docLink}
      actionsSlot={createActionToken ? <AdministrationTableActionsSkeleton createActionToken={createActionToken} deleteAction /> : false}
    >
      {children}
      <div aria-hidden="true" className="tw:invisible tw:flex tw:shrink-0 tw:flex-wrap tw:items-center tw:gap-3">
        <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-sm" />
        {filterActionsSlot}
        <AdministrationSkeleton className="tw:ml-auto tw:h-8 tw:w-[30px]" />
      </div>
      <AdministrationTableSkeleton />
    </AdministrationPageSkeleton>
  );
}
