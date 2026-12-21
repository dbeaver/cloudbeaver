/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { TabContainerTabComponent } from '@cloudbeaver/core-ui';
import type { IConnectionFormProps } from '@cloudbeaver/plugin-connections';

import { SSLPanel } from './SSLPanel.js';

export function bindSSLPanel(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
): TabContainerTabComponent<IConnectionFormProps> {
  return function ScopedSSLPanel(props) {
    return useEffectApplicationSessionOwner() === application ? <SSLPanel {...props} /> : null;
  };
}
