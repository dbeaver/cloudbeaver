/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useMemo, useSyncExternalStore } from 'react';

import { useCaptureViewContext } from '@cloudbeaver/core-view';

import { DATA_CONTEXT_DV_DDM_RS_GROUPING } from './DataContext/DATA_CONTEXT_DV_DDM_RS_GROUPING.js';
import type { IDVResultSetGroupingPresentationState } from './IDVResultSetGroupingPresentationState.js';
import { useGroupingData } from './useGroupingData.js';

interface Props {
  state: IDVResultSetGroupingPresentationState;
}

export function DVResultSetGroupingPresentationContext({ state }: Props): null {
  const commands = useGroupingData(state);
  const query = useSyncExternalStore(state.subscribeQuery, state.getQuerySnapshot, state.getQuerySnapshot);
  const binding = useMemo(() => ({ commands, query }), [commands, query]);

  useCaptureViewContext((context, id) => {
    context.set(DATA_CONTEXT_DV_DDM_RS_GROUPING, binding, id);
  });

  return null;
}
