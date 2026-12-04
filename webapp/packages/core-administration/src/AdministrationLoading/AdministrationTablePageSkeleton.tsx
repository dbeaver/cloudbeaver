/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { PropsWithChildren, ReactNode } from 'react';

import { Button, Translate } from '@cloudbeaver/core-blocks';

import { AdministrationPageSkeleton } from './AdministrationPageSkeleton.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';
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

export function AdministrationTableActionsSkeleton({
  createActionToken,
  deleteAction,
}: {
  createActionToken: string;
  deleteAction?: boolean;
}): React.JSX.Element {
  return (
    <>
      {deleteAction && (
        <span className="tw:relative" aria-hidden="true">
          <Button className="tw:invisible" variant="secondary" icon="trash" iconPlacement="start" viewBox="0 0 24 24" disabled>
            <Translate token="ui_delete" />
          </Button>
          <AdministrationSkeleton className="tw:absolute tw:inset-0" />
        </span>
      )}
      <span className="tw:relative" aria-hidden="true">
        <Button className="tw:invisible" variant="primary" disabled>
          <Translate token={createActionToken} />
        </Button>
        <AdministrationSkeleton className="tw:absolute tw:inset-0" />
      </span>
    </>
  );
}
