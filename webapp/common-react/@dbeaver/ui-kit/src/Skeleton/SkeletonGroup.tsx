/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import clsx from 'clsx';
import type { ComponentPropsWithRef } from 'react';

import { useTranslate } from '@dbeaver/react-translate';

export type SkeletonGroupProps = ComponentPropsWithRef<'div'>;

export function SkeletonGroup({ className, ...props }: SkeletonGroupProps): React.ReactElement {
  const translate = useTranslate();

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={translate('ui_processing_loading', 'Loading...')}
      {...props}
      className={clsx('dbv-kit-skeleton-group', className)}
    />
  );
}
