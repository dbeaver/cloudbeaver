/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ComponentProps } from 'react';

import { AdministrationPageSkeleton } from './AdministrationPageSkeleton.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';
import { AdministrationTableSkeleton } from './AdministrationTableSkeleton.js';

interface Props {
  titleToken: string;
  columns: NonNullable<ComponentProps<typeof AdministrationTableSkeleton>['columns']>;
}

export function AdministrationTablePageSkeleton({ titleToken, columns }: Props): React.JSX.Element {
  return (
    <AdministrationPageSkeleton titleToken={titleToken}>
      <div className="tw:flex tw:shrink-0 tw:flex-wrap tw:items-start tw:justify-between tw:gap-x-6 tw:gap-y-3">
        <AdministrationSkeleton className="tw:h-8 tw:w-full tw:max-w-sm" />
        <AdministrationSkeleton className="tw:size-8" />
      </div>
      <AdministrationTableSkeleton columns={columns} />
    </AdministrationPageSkeleton>
  );
}
