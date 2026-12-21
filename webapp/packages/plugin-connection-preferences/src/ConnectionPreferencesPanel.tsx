/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useCallback, useSyncExternalStore } from 'react';

import { ColoredContainer, Loader } from '@cloudbeaver/core-blocks';

import type { ConnectionPreferencesPanelService } from './ConnectionPreferencesPanelService.js';
import { ConnectionPreferencesFormLoader } from './ConnectionPreferencesForm/ConnectionPreferencesFormLoader.js';

export const ConnectionPreferencesPanel: React.FC<{ panel: ConnectionPreferencesPanelService }> = function ConnectionPreferencesPanel({ panel }) {
  const draft = useSyncExternalStore(panel.subscribe, panel.getSnapshot);

  const close = useCallback(() => panel.close(), [panel]);

  return (
    <ColoredContainer className="tw:h-full">
      <Loader suspense>{draft && <ConnectionPreferencesFormLoader formState={draft} onCancel={close} />}</Loader>
    </ColoredContainer>
  );
};
