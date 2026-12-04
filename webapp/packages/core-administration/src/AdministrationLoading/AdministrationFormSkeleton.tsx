/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { clsx } from '@dbeaver/ui-kit';

import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

interface Props {
  className?: string;
  withActions?: boolean;
}

export function AdministrationFormSkeleton({ className, withActions }: Props): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:min-h-0 tw:w-full tw:flex-col">
      {withActions && (
        <div className="tw:mb-4 tw:flex tw:h-12 tw:shrink-0 tw:justify-end tw:gap-4 tw:border-b-2 tw:border-(--theme-background)">
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
        </div>
      )}
      <div className={clsx('tw:w-full tw:p-6', className)}>
        <div className="tw:flex tw:w-full tw:max-w-xl tw:flex-col tw:gap-5" aria-hidden="true">
          <div className="tw:flex tw:flex-col tw:gap-2">
            <AdministrationSkeleton className="tw:h-3 tw:w-20" />
            <AdministrationSkeleton className="tw:h-8 tw:w-full" />
          </div>
          <div className="tw:flex tw:flex-col tw:gap-2">
            <AdministrationSkeleton className="tw:h-3 tw:w-28" />
            <AdministrationSkeleton className="tw:h-8 tw:w-full" />
          </div>
        </div>
      </div>
    </AdministrationLoadingStatus>
  );
}
