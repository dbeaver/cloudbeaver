/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Atom } from 'effect/reactivity';
import { useContext, useEffect, useMemo, useState } from 'react';

import {
  ConnectionInfoActiveProjectKey,
  ConnectionInfoProjectKey,
  ConnectionInfoResource,
  ConnectionReadSuperseded,
} from '../../ConnectionInfoResource.js';
import type { DatabaseConnection } from '../../DatabaseConnection.js';
import { connectionListCoverageSnapshot, connectionListScopeKey } from '../state/ConnectionListCoverage.js';
import { connectionReadContinuity, ConnectionReadInterrupted } from '../state/ConnectionReadContinuity.js';
import { connectionReadEpoch, connectionReadStatusSnapshot } from '../state/ConnectionReadStatuses.js';
import { projectConnectionRows } from '../state/ConnectionRows.js';
import { useConnectionReadDemand } from './useConnectionReadDemand.js';

const empty = Atom.make<readonly DatabaseConnection[]>(Object.freeze([]));
const absent = Atom.make(undefined);

interface IConnectionListView {
  readonly connections: readonly DatabaseConnection[];
  readonly loaded: boolean;
}

export function useProjectConnections(projectIds: readonly string[], active = true): IConnectionListView {
  const ids = JSON.stringify([...new Set(projectIds)].sort());
  const key = useMemo(() => (ids === '[]' ? null : ConnectionInfoProjectKey(...(JSON.parse(ids) as string[]))), [ids]);

  return useConnectionList(key, 'projects', ids, active);
}

export function useActiveProjectConnections(active = true): IConnectionListView {
  const projectsService = useService(ProjectsService);
  const ids = JSON.stringify([...new Set(projectsService.activeProjects.map(project => project.id))].sort());

  return useConnectionList(ConnectionInfoActiveProjectKey, 'active', ids, active);
}

function useConnectionList(
  key: typeof ConnectionInfoActiveProjectKey | ReturnType<typeof ConnectionInfoProjectKey> | null,
  kind: 'active' | 'projects',
  ids: string,
  active: boolean,
): IConnectionListView {
  const session = useEffectSession();
  const connectionInfoResource = useService(ConnectionInfoResource);
  const errors = useContext(ErrorContext);
  const epoch = useAtomValue(connectionReadEpoch);
  const continuity = useAtomValue(connectionReadContinuity);
  const rows = useAtomValue(session?.active && key ? projectConnectionRows(ids) : empty);
  const scope = useMemo(() => connectionListScopeKey({ kind, projectIds: JSON.parse(ids) as string[] }), [kind, ids]);
  const coverage = useAtomValue(key ? connectionListCoverageSnapshot(scope) : absent);

  const status = useAtomValue(key ? connectionReadStatusSnapshot(key.toString()) : absent);
  const demands = active && session?.active === true && key !== null;
  const [attempt, setAttempt] = useState(0);

  useConnectionReadDemand(demands);

  useEffect(() => {
    if (!demands || !session?.active || !key || continuity.interrupted || status?.exception || coverage?.fresh === true) {
      return;
    }

    let mounted = true;
    const current = () =>
      mounted &&
      session.active &&
      session.registry.get(connectionReadEpoch) === epoch &&
      session.registry.get(connectionReadContinuity) === continuity;

    const retry = () => {
      if (current()) {
        setAttempt(previous => previous + 1);
      }
    };

    void connectionInfoResource.load(key).catch(cause => {
      if (!current() || cause instanceof ConnectionReadInterrupted) {
        return;
      }

      if (cause instanceof ConnectionReadSuperseded) {
        retry();
      } else if (!connectionInfoResource.getException(key)) {
        errors?.catch(new LoadingError(retry, undefined, { cause }));
      }
    });

    return () => {
      mounted = false;
    };
  }, [attempt, connectionInfoResource, continuity, coverage, demands, epoch, errors, key, scope, session, status?.exception]);

  if (demands && !continuity.interrupted && status?.exception) {
    throw status.exception;
  }

  return { connections: rows, loaded: key === null || (!continuity.interrupted && coverage?.fresh === true) };
}
