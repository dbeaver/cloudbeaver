/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { useAtomValue } from '@effect/atom-react';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { connectionReadStatusSnapshot, type IConnectionReadStatus } from '../state/ConnectionReadStatuses.js';
import { connectionRowIdentity, connectionRowSnapshot } from '../state/ConnectionRows.js';

const absent = Atom.make(undefined);

export function useConnectionSnapshot(key: IConnectionInfoParams | null | undefined): DatabaseConnection | undefined {
  const session = useEffectSession();

  return useAtomValue(session?.active && key ? connectionRowSnapshot(connectionRowIdentity(key)) : absent);
}

export function useConnectionReadStatus(key: IConnectionInfoParams | null | undefined): IConnectionReadStatus | undefined {
  const session = useEffectSession();

  return useAtomValue(session?.active && key ? connectionReadStatusSnapshot(connectionRowIdentity(key)) : absent);
}
