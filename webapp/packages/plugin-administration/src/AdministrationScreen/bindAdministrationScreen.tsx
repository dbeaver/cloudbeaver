/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createPlaceholderWithExpiry } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { ScreenComponent } from '@cloudbeaver/core-routing';

import { bindAdministration, type IAdministrationRenderBinding } from '../Administration/bindAdministration.js';
import { AdministrationScreen, createAdministrationScreen } from './AdministrationScreen.js';
import { createAdministrationTopAppBar } from './AdministrationTopAppBar/AdministrationTopAppBar.js';
import type { AdministrationTopAppBarService } from './AdministrationTopAppBar/AdministrationTopAppBarService.js';
import type { IAdministrationScreenParams } from './IAdministrationScreenParams.js';

export function bindAdministrationScreen(
  provider: IServiceProvider,
  binding: IAdministrationRenderBinding & { readonly administrationNavBarPlaceholder: AdministrationTopAppBarService['navBarPlaceholder'] },
): ScreenComponent<IAdministrationScreenParams> {
  const BoundScreen = createAdministrationScreen(
    bindAdministration(provider, binding),
    () => binding.tabStateSource,
    createAdministrationTopAppBar(() => binding.administrationNavBarPlaceholder, createPlaceholderWithExpiry(binding.sessionExpiry)),
  );

  return function ProviderAdministrationScreen(props) {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundScreen {...props} /> : <AdministrationScreen {...props} />;
  };
}
