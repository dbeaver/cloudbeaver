/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationContentSkeleton } from '../Administration/AdministrationContentSkeleton.js';
import { AdministrationNavigationSkeleton } from '../Administration/AdministrationNavigationSkeleton.js';

export function AdministrationRouteSkeleton(): React.JSX.Element {
  return (
    <div className="tw:flex tw:min-h-0 tw:flex-1 tw:flex-col">
      <div className="tw:h-12 tw:shrink-0 tw:bg-(--theme-primary)" aria-hidden="true" />
      <div className="tw:flex tw:min-h-0 tw:flex-1">
        <AdministrationNavigationSkeleton />
        <AdministrationContentSkeleton />
      </div>
    </div>
  );
}
