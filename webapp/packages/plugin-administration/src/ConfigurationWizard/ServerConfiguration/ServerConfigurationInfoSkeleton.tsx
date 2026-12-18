/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Suspense } from 'react';

import { AdministrationSkeleton } from '@cloudbeaver/core-administration';
import { useTranslate } from '@cloudbeaver/core-blocks';

import { ServerConfigurationExtraFieldsSkeleton } from './Form/ServerConfigurationExtraFieldsSkeleton.js';
import { ServerConfigurationInfoFields } from './Form/ServerConfigurationInfoFields.js';

export function ServerConfigurationInfoSkeleton(): React.JSX.Element {
  const translate = useTranslate();

  return (
    <div role="status" aria-label={translate('ui_processing_loading')} className="tw:shrink-0">
      <Suspense
        fallback={
          <div
            aria-hidden="true"
            className="tw:flex tw:w-full tw:max-w-160 tw:flex-col tw:gap-6 tw:rounded-xl tw:border tw:border-(--theme-background) tw:bg-(--theme-surface) tw:p-6"
          >
            <AdministrationSkeleton className="tw:h-[66px]" />
            <AdministrationSkeleton className="tw:h-[156px]" />
            <AdministrationSkeleton className="tw:h-[66px] tw:max-w-52" />
            <AdministrationSkeleton className="tw:h-24" />
            <ServerConfigurationExtraFieldsSkeleton />
          </div>
        }
      >
        <fieldset
          className="tw:m-0 tw:min-w-0 tw:border-0 tw:p-0 tw:[&_input]:text-transparent! tw:[&_textarea]:text-transparent! tw:[&_input:not([type=checkbox])]:bg-(--theme-background)! tw:[&_textarea]:bg-(--theme-background)!"
          aria-hidden="true"
          disabled
          inert
        >
          <ServerConfigurationInfoFields serverConfig={{ supportedHosts: '' }}>
            <ServerConfigurationExtraFieldsSkeleton />
          </ServerConfigurationInfoFields>
        </fieldset>
      </Suspense>
    </div>
  );
}
