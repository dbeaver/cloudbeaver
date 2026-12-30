/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import clsx from 'clsx';
import type { ComponentPropsWithRef } from 'react';

import './Skeleton.css';

export type SkeletonProps = Omit<ComponentPropsWithRef<'div'>, 'children'>;

export function Skeleton({ className, ...props }: SkeletonProps): React.ReactElement {
  return <div aria-hidden="true" {...props} className={clsx('dbv-kit-skeleton', className)} />;
}
