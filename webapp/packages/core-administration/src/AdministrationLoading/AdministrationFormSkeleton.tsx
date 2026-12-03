/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationLoadingStatus } from './AdministrationLoadingStatus.js';
import { AdministrationSkeleton } from './AdministrationSkeleton.js';

const LABEL_WIDTHS = ['tw:w-20', 'tw:w-28', 'tw:w-24', 'tw:w-16'];

export function AdministrationFormSkeleton(): React.JSX.Element {
  return (
    <AdministrationLoadingStatus className="tw:flex tw:w-full tw:max-w-xl tw:flex-col tw:gap-5 tw:p-4">
      {LABEL_WIDTHS.map(width => (
        <div key={width} className="tw:flex tw:flex-col tw:gap-2">
          <AdministrationSkeleton className={`tw:h-3 ${width}`} />
          <AdministrationSkeleton className="tw:h-9 tw:w-full" />
        </div>
      ))}
    </AdministrationLoadingStatus>
  );
}
