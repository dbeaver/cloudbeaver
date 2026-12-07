/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';

import type { ServerConfigurationState } from '../state/createServerConfigurationState.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';

export function useServerConfigurationState(): ServerConfigurationState {
  const state = useAtomValue(serverConfigurationState);

  if (!state) {
    throw new Error('Server configuration bindings are not initialized');
  }

  return state;
}
