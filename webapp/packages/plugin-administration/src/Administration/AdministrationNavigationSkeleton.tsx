/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationSkeleton } from '@cloudbeaver/core-administration';

export function AdministrationNavigationSkeleton(): React.JSX.Element {
  return (
    <div
      className="tw:w-60 tw:shrink-0 tw:overflow-hidden tw:border-e tw:border-(--theme-background) tw:bg-(--theme-surface) tw:px-5 tw:py-4"
      data-administration-navigation-skeleton
      aria-hidden="true"
    >
      {Array.from({ length: 7 }, (_, row) => (
        <div key={row} className="tw:flex tw:h-[34px] tw:items-center tw:gap-3">
          <AdministrationSkeleton className="tw:size-4" />
          <AdministrationSkeleton className={row % 2 ? 'tw:h-3 tw:w-24' : 'tw:h-3 tw:w-32'} />
        </div>
      ))}
    </div>
  );
}
