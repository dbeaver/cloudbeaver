/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationPageSkeleton, AdministrationSkeleton } from '@cloudbeaver/core-administration/loading';

import { SettingsAdministrationContentSkeleton } from './SettingsAdministrationContentSkeleton.js';

export function SettingsAdministrationPageSkeleton(): React.JSX.Element {
  return (
    <AdministrationPageSkeleton
      titleToken="plugin_settings_administration_drawer_item_title"
      actionsSlot={
        <>
          <span aria-hidden="true" className="tw:h-8 tw:w-32" />
          <AdministrationSkeleton className="tw:h-8 tw:w-[68px]" />
          <AdministrationSkeleton className="tw:h-8 tw:w-16" />
        </>
      }
    >
      <SettingsAdministrationContentSkeleton />
    </AdministrationPageSkeleton>
  );
}
