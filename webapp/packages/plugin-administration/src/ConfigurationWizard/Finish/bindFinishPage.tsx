/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may not use this file except in compliance with the License.
 */
import type { ConfigurationWizardService } from '@cloudbeaver/core-administration';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';

import { createFinishPage, FinishPage } from './FinishPage.js';

export function bindFinishPage(provider: IServiceProvider, wizard: Pick<ConfigurationWizardService, 'next'>): React.FC {
  const BoundFinishPage = createFinishPage(() => wizard);

  return function ProviderFinishPage() {
    const currentProvider = useCurrentServiceProvider();

    return currentProvider === provider ? <BoundFinishPage /> : <FinishPage />;
  };
}
