/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { clsx } from '@dbeaver/ui-kit';

import { AdministrationSkeleton } from './AdministrationSkeleton.js';

interface Props {
  className?: string;
  kind?: 'input' | 'textarea' | 'checkbox';
  description?: boolean;
}

export function AdministrationFieldSkeleton({ className, kind = 'input', description }: Props): React.JSX.Element {
  if (kind === 'checkbox') {
    return (
      <div className={clsx('tw:flex tw:items-start tw:gap-3', className)}>
        <AdministrationSkeleton className="tw:size-4 tw:shrink-0" />
        <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-2">
          <AdministrationSkeleton className="tw:h-4 tw:w-32" />
          {description && <AdministrationSkeleton className="tw:h-3 tw:w-48 tw:max-w-full" />}
        </div>
      </div>
    );
  }

  return (
    <div className={clsx('tw:flex tw:min-w-0 tw:flex-col tw:gap-3', className)}>
      <AdministrationSkeleton className="tw:h-4 tw:w-24 tw:max-w-full" />
      <AdministrationSkeleton className={kind === 'textarea' ? 'tw:h-[72px] tw:w-full' : 'tw:h-8 tw:w-full'} />
      {description && <AdministrationSkeleton className="tw:h-3 tw:w-48 tw:max-w-full" />}
    </div>
  );
}
