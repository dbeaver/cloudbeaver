/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ReactNode } from 'react';

import { AdministrationPageSkeleton, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

const MENU_ITEMS = [0, 1, 2, 3, 4, 5];

export function AdministrationScreenSkeleton({ contentSlot }: { contentSlot?: ReactNode }): React.JSX.Element {
  return (
    <div className="tw:flex tw:flex-1 tw:min-h-0 tw:min-w-0">
      <div className="tw:flex tw:w-60 tw:shrink-0 tw:flex-col tw:gap-4 tw:border-e tw:border-(--theme-background) tw:p-4">
        {MENU_ITEMS.map(item => (
          <AdministrationSkeleton key={item} className="tw:h-5 tw:w-3/4" />
        ))}
      </div>
      {contentSlot ?? <AdministrationPageSkeleton />}
    </div>
  );
}
