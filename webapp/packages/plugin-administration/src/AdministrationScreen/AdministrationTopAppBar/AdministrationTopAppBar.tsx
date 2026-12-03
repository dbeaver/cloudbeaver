/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';
import { Loader, LoaderFallbackContext, Placeholder } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { AdministrationTopAppBarService } from './AdministrationTopAppBarService.js';

const action = (
  <AdministrationSkeleton className="tw:h-6 tw:w-8 tw:[--administration-skeleton-color:color-mix(in_srgb,currentColor_25%,transparent)]" />
);
const fallbacks = { block: action, inline: action };

export function AdministrationTopAppBar() {
  const administrationTopAppBarService = useService(AdministrationTopAppBarService);

  return (
    <LoaderFallbackContext.Provider value={fallbacks}>
      <Loader
        fallback={
          <div className="tw:flex tw:h-12 tw:shrink-0 tw:items-center tw:justify-between tw:bg-(--theme-primary) tw:px-4 tw:text-(--theme-on-primary)">
            <AdministrationSkeleton className="tw:h-8 tw:w-40 tw:[--administration-skeleton-color:color-mix(in_srgb,currentColor_25%,transparent)]" />
            <AdministrationSkeleton className="tw:h-8 tw:w-32 tw:[--administration-skeleton-color:color-mix(in_srgb,currentColor_25%,transparent)]" />
          </div>
        }
        suspense
      >
        <Placeholder container={administrationTopAppBarService.navBarPlaceholder} />
      </Loader>
    </LoaderFallbackContext.Provider>
  );
}
