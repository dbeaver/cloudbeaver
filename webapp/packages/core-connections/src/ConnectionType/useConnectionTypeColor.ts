/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IConnectionInfoParams } from '../CONNECTION_INFO_PARAM_SCHEMA.js';
import { useConnectionSnapshot } from '../Effect/react/useConnectionSnapshot.js';
import { useColorForConnectionType } from './useConnectionTypes.js';

export function useConnectionTypeColor(connectionKey: IConnectionInfoParams | undefined): string | undefined {
  const connection = useConnectionSnapshot(connectionKey);

  return useColorForConnectionType(connection?.connectionType);
}
