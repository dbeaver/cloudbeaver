/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ReactNode } from 'react';

import { AdministrationPageSkeleton } from '@cloudbeaver/core-administration/loading';

export function AdministrationScreenSkeleton({ contentSlot }: { contentSlot?: ReactNode }): React.JSX.Element {
  return (
    <div className="tw:flex tw:flex-1 tw:min-h-0 tw:min-w-0">
      <div aria-hidden="true" className="tw:w-60 tw:shrink-0 tw:border-e tw:border-(--theme-background)" />
      {contentSlot ?? <AdministrationPageSkeleton />}
    </div>
  );
}
