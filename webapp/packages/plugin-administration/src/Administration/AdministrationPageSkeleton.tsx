/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Skeleton, SkeletonGroup } from '@cloudbeaver/core-blocks';

export function AdministrationPageSkeleton(): React.ReactElement {
  return (
    <SkeletonGroup className="tw:flex tw:flex-1 tw:min-w-0 tw:flex-col tw:gap-6 tw:px-8 tw:py-6 tw:bg-(--theme-sub-secondary) tw:max-[720px]:px-4 tw:max-[720px]:py-5">
      <Skeleton className="tw:h-8 tw:w-56 tw:max-w-full" />
      <Skeleton className="tw:h-8 tw:w-1/2" />
      <Skeleton className="tw:flex-1 tw:max-h-72 tw:rounded-lg" />
    </SkeletonGroup>
  );
}
