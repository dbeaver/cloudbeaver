/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { clsx } from '@dbeaver/ui-kit';
import type { ComponentProps } from 'react';

import { AdministrationFieldSkeleton } from './AdministrationFieldSkeleton.js';
import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

type FieldKind = NonNullable<ComponentProps<typeof AdministrationFieldSkeleton>['kind']>;

interface Props {
  fields: readonly FieldKind[];
  className?: string;
  tabCount?: number;
}

export function AdministrationFormSkeleton({ fields, className, tabCount = 0 }: Props): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:w-full tw:flex-col tw:overflow-hidden">
      {tabCount > 0 && (
        <div className="tw:mb-4 tw:flex tw:h-12 tw:shrink-0 tw:items-end tw:justify-between tw:gap-4 tw:border-b-2 tw:border-(--theme-background) tw:pb-3">
          <div className="tw:flex tw:gap-8 tw:px-4">
            {Array.from({ length: tabCount }, (_, index) => (
              <AdministrationSkeleton key={index} className="tw:h-3 tw:w-16" />
            ))}
          </div>
          <div className="tw:flex tw:gap-4">
            <AdministrationSkeleton className="tw:h-8 tw:w-16" />
            <AdministrationSkeleton className="tw:h-8 tw:w-16" />
          </div>
        </div>
      )}
      <div className={clsx('tw:flex tw:w-full tw:flex-col tw:gap-5 tw:p-6', className)}>
        {fields.map((kind, index) => (
          <AdministrationFieldSkeleton key={index} kind={kind} />
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
}
