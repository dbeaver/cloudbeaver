/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus, AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { Card, s, useS } from '@cloudbeaver/core-blocks';

import styles from './AuthenticationProviders.module.css';

export function AuthenticationProvidersSkeleton(): React.JSX.Element {
  const classes = useS(styles);

  return (
    <AdministrationLoadingStatus className={s(classes, { layout: true })}>
      <div className={s(classes, { toolbar: true })} aria-hidden="true">
        <AdministrationSkeleton className={s(classes, { search: true }, 'tw:h-8')} />
        <AdministrationSkeleton className="tw:h-[30px] tw:w-72 tw:max-w-full" />
      </div>
      <div className={s(classes, { list: true })} aria-hidden="true">
        {[0, 1, 2, 3].map(row => (
          <Card key={row} className="tw:gap-4 tw:p-5">
            <div className="tw:flex tw:items-center tw:gap-4">
              <AdministrationSkeleton className="tw:size-11" />
              <AdministrationSkeleton className="tw:h-4 tw:w-1/3" />
              <AdministrationSkeleton className="tw:ms-auto tw:h-6 tw:w-11 tw:rounded-full" />
            </div>
            <AdministrationSkeleton className="tw:h-3 tw:w-5/6" />
            <AdministrationSkeleton className="tw:h-3 tw:w-1/2" />
          </Card>
        ))}
      </div>
    </AdministrationLoadingStatus>
  );
}
