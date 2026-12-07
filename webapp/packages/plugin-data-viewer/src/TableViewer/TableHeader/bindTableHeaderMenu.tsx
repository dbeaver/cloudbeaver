/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useBoundShellMenuBinding } from '@cloudbeaver/core-app';
import type { PlaceholderComponent } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { BoundTableHeaderMenu, TableHeaderMenu } from './TableHeaderMenu.js';
import type { ITableHeaderPlaceholderProps } from './TableHeaderService.js';

export function bindTableHeaderMenu(provider: IServiceProvider): PlaceholderComponent<ITableHeaderPlaceholderProps> {
  return function ProviderTableHeaderMenu(props) {
    const currentProvider = useCurrentServiceProvider();
    const binding = useBoundShellMenuBinding();

    return currentProvider === provider && binding?.provider === provider && binding.loaderExpiry ? (
      <BoundTableHeaderMenu {...props} binding={binding} />
    ) : (
      <TableHeaderMenu {...props} />
    );
  };
}
