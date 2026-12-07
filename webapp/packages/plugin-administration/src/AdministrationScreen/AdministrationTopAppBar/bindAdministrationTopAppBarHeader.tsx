/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { TranslationRenderContext } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { ScreenService } from '@cloudbeaver/core-routing';

import { AdministrationTopAppBarHeader, BoundAdministrationTopAppBarHeader } from './AdministrationTopAppBarHeader.js';

export function bindAdministrationTopAppBarHeader(provider: IServiceProvider, screenService: Pick<ScreenService, 'navigateToRoot'>): React.FC {
  return function ProviderAdministrationTopAppBarHeader() {
    const currentProvider = useCurrentServiceProvider();
    const translation = useContext(TranslationRenderContext);
    const theme = useBoundShellTheme();

    return currentProvider === provider && translation?.provider === provider && theme ? (
      <BoundAdministrationTopAppBarHeader screenService={screenService} translate={translation.source.translate} theme={theme} />
    ) : (
      <AdministrationTopAppBarHeader />
    );
  };
}
