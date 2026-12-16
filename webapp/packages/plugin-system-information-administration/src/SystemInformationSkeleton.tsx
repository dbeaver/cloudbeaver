/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { AdministrationSkeleton, AdministrationFormSkeleton, AdministrationPageSkeleton } from '@cloudbeaver/core-administration';
import { Group } from '@cloudbeaver/core-blocks';

export function SystemInformationSkeleton(): React.JSX.Element {
  return (
    <AdministrationPageSkeleton
      titleToken="plugin_system_information_administration_tab_title"
      actionsSlot={<AdministrationSkeleton className="tw:h-8 tw:w-16" />}
    >
      <Group gap medium wrap>
        <AdministrationFormSkeleton />
      </Group>
    </AdministrationPageSkeleton>
  );
}
