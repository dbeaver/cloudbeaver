/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffect, useMemo } from 'react';
import { useService, useContainer } from '@cloudbeaver/core-di';
import { ConnectionFormState } from './ConnectionFormState.js';
import { ConnectionFormService } from './ConnectionFormService.js';
import type { IConnectionFormState } from './IConnectionFormState.js';
import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';

const EMPTY_CONNECTION_INFO_PARAMS: IConnectionFormState = {
  projectId: '',
  availableDrivers: [],
  type: 'admin',
  requiredNetworkHandlersIds: [],
  connectionId: undefined,
};

export function useConnectionFormState(params: IConnectionInfoParams, configure?: (state: ConnectionFormState) => any): ConnectionFormState {
  const serviceProvider = useContainer();
  const connectionFormService = useService(ConnectionFormService);
  const formState = useMemo(() => {
    const state = new ConnectionFormState(serviceProvider, connectionFormService, {
      ...EMPTY_CONNECTION_INFO_PARAMS,
      projectId: params.projectId,
      connectionId: params.connectionId,
    });
    configure?.(state);
    return state;
  }, [serviceProvider, connectionFormService, params.projectId, params.connectionId]);

  useEffect(() => () => void formState.dispose(), [formState]);

  return formState;
}
