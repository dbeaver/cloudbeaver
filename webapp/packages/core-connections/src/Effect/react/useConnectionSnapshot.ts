/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { NavNode } from '@cloudbeaver/core-navigation-tree';
import { useAtomValue } from '@effect/atom-react';
import { Atom } from 'effect/reactivity';

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { connectionReadStatusSnapshot, type IConnectionReadStatus } from '../state/ConnectionReadStatuses.js';
import { connectionForNodeSnapshot, connectionNodeIdentity, connectionRowIdentity, connectionRowSnapshot } from '../state/ConnectionRows.js';

const absent = Atom.make(undefined);
const selectedConnections = Atom.family((selection: string) => {
  const rows = (JSON.parse(selection) as Array<string | null>).map(identity => connectionForNodeSnapshot(identity));
  return Atom.make(get => rows.map(row => get(row)));
});

export function useConnectionForNode(node: NavNode | undefined): DatabaseConnection | undefined {
  const session = useEffectSession();
  return useAtomValue(connectionForNodeSnapshot(session?.active ? connectionNodeIdentity(node) : null));
}

export function useConnectionsForNodes(nodes: readonly (NavNode | undefined)[]): readonly (DatabaseConnection | undefined)[] {
  const session = useEffectSession();
  return useAtomValue(selectedConnections(session?.active ? JSON.stringify(nodes.map(connectionNodeIdentity)) : '[]'));
}

export function useConnectionSnapshot(key: IConnectionInfoParams | null | undefined): DatabaseConnection | undefined {
  const session = useEffectSession();

  return useAtomValue(session?.active && key ? connectionRowSnapshot(connectionRowIdentity(key)) : absent);
}

export function useConnectionReadStatus(key: IConnectionInfoParams | null | undefined): IConnectionReadStatus | undefined {
  const session = useEffectSession();

  return useAtomValue(session?.active && key ? connectionReadStatusSnapshot(connectionRowIdentity(key)) : absent);
}
