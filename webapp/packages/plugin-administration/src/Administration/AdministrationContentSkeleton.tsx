/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { Translate } from '@cloudbeaver/core-blocks';

export function AdministrationContentSkeleton(): React.JSX.Element {
  return (
    <div role="status" className="tw:min-w-0 tw:flex-1 tw:overflow-hidden tw:px-8 tw:py-6 tw:max-[720px]:px-4 tw:max-[720px]:py-5">
      <span className="tw:sr-only">
        <Translate token="ui_processing_loading" />
      </span>
      <div className="tw:mb-6 tw:flex tw:h-[34px] tw:items-center">
        <AdministrationSkeleton className="tw:h-6 tw:w-44 tw:max-w-full" />
      </div>
      <AdministrationSkeleton className="tw:h-8 tw:max-w-sm" />
      <div className="tw:mt-5 tw:flex tw:max-w-xl tw:flex-col tw:gap-6 tw:py-4">
        <AdministrationSkeleton className="tw:h-3 tw:w-2/3" />
        <AdministrationSkeleton className="tw:h-3 tw:w-full" />
        <AdministrationSkeleton className="tw:h-3 tw:w-1/2" />
      </div>
    </div>
  );
}
