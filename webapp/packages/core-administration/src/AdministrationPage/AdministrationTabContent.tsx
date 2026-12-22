/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Suspense } from 'react';

import { Skeleton, SkeletonGroup } from '@cloudbeaver/core-blocks';

export function AdministrationTabContent({ children }: React.PropsWithChildren): React.ReactElement {
  return (
    <Suspense
      fallback={
        <SkeletonGroup className="tw:row-start-3 tw:w-full tw:max-w-2xl">
          <Skeleton className="tw:h-72 tw:rounded-lg" />
        </SkeletonGroup>
      }
    >
      {children}
    </Suspense>
  );
}
