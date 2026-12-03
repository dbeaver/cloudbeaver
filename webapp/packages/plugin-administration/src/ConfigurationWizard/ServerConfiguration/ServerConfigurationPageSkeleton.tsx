/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationPageSkeleton, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

import { ServerConfigurationInfoSkeleton } from './ServerConfigurationInfoSkeleton.js';

const TAB_WIDTHS = ['tw:w-32', 'tw:w-24', 'tw:w-28', 'tw:w-20'];

export function ServerConfigurationPageSkeleton(): React.JSX.Element {
  return (
    <AdministrationPageSkeleton
      titleToken="administration_configuration_wizard_configuration"
      navigationSlot={
        <div className="tw:flex tw:h-[45px] tw:items-center tw:gap-6 tw:overflow-hidden tw:border-b tw:border-(--theme-background)">
          {TAB_WIDTHS.map(width => (
            <AdministrationSkeleton key={width} className={`tw:h-3 tw:shrink-0 ${width}`} />
          ))}
        </div>
      }
    >
      <ServerConfigurationInfoSkeleton />
    </AdministrationPageSkeleton>
  );
}
