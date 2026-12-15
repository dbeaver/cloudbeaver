/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createElement, Suspense, type ComponentProps, type ComponentType } from 'react';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Skeleton } from '@dbeaver/ui-kit';

const defaultFallback = createElement(Skeleton, { className: 'tw:w-full tw:h-1 tw:shrink-0' });
const pageFallback = createElement(Skeleton, { className: 'tw:row-start-1 tw:col-start-1 tw:mb-6 tw:h-[34px] tw:w-44 tw:max-w-full' });

function lazySkeleton<T extends ComponentType<any>>(load: () => Promise<T>, fallback = defaultFallback): T {
  const Component = importLazyComponent(load);

  return function LoadingSkeleton(props: ComponentProps<T>) {
    return createElement(Suspense, { fallback }, createElement(Component, props));
  } as T;
}

export const AdministrationFormSkeleton = lazySkeleton(() => import('./AdministrationFormSkeleton.js').then(m => m.AdministrationFormSkeleton));
export const AdministrationLoadingStatus = lazySkeleton(() => import('./AdministrationLoadingStatus.js').then(m => m.AdministrationLoadingStatus));
export const AdministrationPageSkeleton = lazySkeleton(
  () => import('./AdministrationPageSkeleton.js').then(m => m.AdministrationPageSkeleton),
  pageFallback,
);

export const AdministrationTableSkeleton = lazySkeleton(() => import('./AdministrationTableSkeleton.js').then(m => m.AdministrationTableSkeleton));
export const AdministrationTableActionsSkeleton = lazySkeleton(() =>
  import('./AdministrationTableActionsSkeleton.js').then(m => m.AdministrationTableActionsSkeleton),
);

export const AdministrationTablePageSkeleton = lazySkeleton(
  () => import('./AdministrationTablePageSkeleton.js').then(m => m.AdministrationTablePageSkeleton),
  pageFallback,
);
