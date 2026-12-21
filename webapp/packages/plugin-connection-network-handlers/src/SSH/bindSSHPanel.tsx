/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { BoundSelect, type useAutoLoad, useAutoLoadWith } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { SessionExpireService } from '@cloudbeaver/core-root';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import type { IConnectionFormProps } from '@cloudbeaver/plugin-connections';
import { createSSHForm } from '@cloudbeaver/plugin-network-handlers';

import { createSSH } from './SSH.js';
import { createSSHPanel } from './SSHPanel.js';

export function bindSSHPanel(
  application: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>,
  expiry: Pick<SessionExpireService, 'getExpiredSnapshot'>,
  translationSource: Pick<LocalizationService, 'translate' | 'subscribeTranslation'>,
): TabContainerPanelComponent<IConnectionFormProps> {
  const sessionExpiry = {
    get expired() {
      return expiry.getExpiredSnapshot();
    },
  };

  const useBoundAutoLoad: typeof useAutoLoad = (...args) => useAutoLoadWith(sessionExpiry, ...args);
  const BoundSSHForm = createSSHForm(props => <BoundSelect {...props} translationSource={translationSource} />);
  const BoundPanel = createSSHPanel(useBoundAutoLoad, createSSH(useBoundAutoLoad, BoundSSHForm));

  return function ScopedSSHPanel(props) {
    return useEffectApplicationSessionOwner() === application ? <BoundPanel {...props} /> : null;
  };
}
