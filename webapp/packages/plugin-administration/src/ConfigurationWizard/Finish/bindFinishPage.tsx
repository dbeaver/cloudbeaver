/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may not use this file except in compliance with the License.
 */
import type { ConfigurationWizardService } from '@cloudbeaver/core-administration';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { createFinishPage } from './FinishPage.js';

export function bindFinishPage(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  wizard: Pick<ConfigurationWizardService, 'next'>,
): React.FC {
  const BoundFinishPage = createFinishPage(() => wizard);

  return function ScopedFinishPage() {
    return useEffectApplicationSessionOwner() === application ? <BoundFinishPage /> : null;
  };
}
