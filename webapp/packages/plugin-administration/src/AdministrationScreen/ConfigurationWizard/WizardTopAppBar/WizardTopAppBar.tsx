/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ComponentType, PropsWithChildren } from 'react';

import { Placeholder, TopAppBar } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';

import { WizardTopAppBarService } from './WizardTopAppBarService.js';

export function createWizardTopAppBar(
  useTopBarPlaceholder: () => WizardTopAppBarService['placeholder'],
  BarPlaceholder: typeof Placeholder = Placeholder,
  Header: ComponentType<PropsWithChildren> = TopAppBar,
): React.FC {
  return function WizardTopAppBar() {
    const placeholder = useTopBarPlaceholder();

    return (
      <Header>
        <BarPlaceholder container={placeholder} />
      </Header>
    );
  };
}

export const WizardTopAppBar = createWizardTopAppBar(function useLegacyTopBarPlaceholder() {
  return useService(WizardTopAppBarService).placeholder;
});
