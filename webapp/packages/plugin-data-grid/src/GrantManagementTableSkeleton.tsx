/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationTableSkeleton } from '@cloudbeaver/core-administration';
import { Filter, useTranslate } from '@cloudbeaver/core-blocks';

export function GrantManagementTableSkeleton(): React.JSX.Element {
  const translate = useTranslate();

  return (
    <div className="tw:flex-1 tw:flex tw:flex-col tw:gap-2 tw:min-w-0 tw:overflow-auto">
      <div className="tw:flex tw:items-center tw:gap-6" inert>
        <Filter placeholder={translate('ui_search')} disabled />
      </div>
      <AdministrationTableSkeleton />
    </div>
  );
}
