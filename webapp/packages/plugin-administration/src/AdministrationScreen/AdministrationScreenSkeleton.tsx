/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationContentSkeleton } from '../Administration/AdministrationContentSkeleton.js';
import { AdministrationNavigationSkeleton } from '../Administration/AdministrationNavigationSkeleton.js';

export function AdministrationScreenSkeleton(): React.JSX.Element {
  return (
    <div className="tw:flex tw:flex-1 tw:min-h-0 tw:min-w-0 tw:bg-(--theme-sub-secondary)" aria-busy="true">
      <AdministrationNavigationSkeleton />
      <AdministrationContentSkeleton />
    </div>
  );
}
