/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createPlaceholderWithExpiry } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ScreenComponent } from '@cloudbeaver/core-routing';

import { bindAdministration, type IAdministrationRenderBinding } from '../Administration/bindAdministration.js';
import { createAdministrationScreen } from './AdministrationScreen.js';
import { createAdministrationTopAppBar } from './AdministrationTopAppBar/AdministrationTopAppBar.js';
import type { AdministrationTopAppBarService } from './AdministrationTopAppBar/AdministrationTopAppBarService.js';
import type { IAdministrationScreenParams } from './IAdministrationScreenParams.js';

export function bindAdministrationScreen(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  binding: IAdministrationRenderBinding & { readonly administrationNavBarPlaceholder: AdministrationTopAppBarService['navBarPlaceholder'] },
): ScreenComponent<IAdministrationScreenParams> {
  const BoundScreen = createAdministrationScreen(
    bindAdministration(binding),
    () => binding.tabStateSource,
    createAdministrationTopAppBar(() => binding.administrationNavBarPlaceholder, createPlaceholderWithExpiry(binding.sessionExpiry)),
  );

  return function ScopedAdministrationScreen(props) {
    return useEffectApplicationSessionOwner() === application ? <BoundScreen {...props} /> : null;
  };
}
