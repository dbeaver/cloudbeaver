/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { importLazyComponent } from '@cloudbeaver/core-blocks';

import type { IAdministrationTablePageSkeletonProps } from './AdministrationTablePageSkeleton.js';

export const AdministrationFormSkeleton = importLazyComponent(() =>
  import('./AdministrationFormSkeleton.js').then(m => m.AdministrationFormSkeleton),
);
export const AdministrationLoadingStatus = importLazyComponent(() =>
  import('./AdministrationLoadingStatus.js').then(m => m.AdministrationLoadingStatus),
);
export const AdministrationPageSkeleton = importLazyComponent(() =>
  import('./AdministrationPageSkeleton.js').then(m => m.AdministrationPageSkeleton),
);
export const AdministrationTableActionsSkeleton = importLazyComponent(() =>
  import('./AdministrationTableActionsSkeleton.js').then(m => m.AdministrationTableActionsSkeleton),
);
export const AdministrationTablePageSkeleton = importLazyComponent(() =>
  import('./AdministrationTablePageSkeleton.js').then(m => m.AdministrationTablePageSkeleton),
);
export const AdministrationTableSkeleton = importLazyComponent(() =>
  import('./AdministrationTableSkeleton.js').then(m => m.AdministrationTableSkeleton),
);

export function createTablePageSkeleton(props: IAdministrationTablePageSkeletonProps): React.FC {
  return importLazyComponent(() => import('./createTablePageSkeleton.js').then(m => m.createTablePageSkeleton(props)));
}
