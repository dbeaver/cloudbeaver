/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type TeamInfo, withTeamCreationTime } from '@cloudbeaver/core-authentication';
import { adminTeams } from '@cloudbeaver/core-authentication/Effect/state/adminTeams.js';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomSuspense, useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useMemo } from 'react';

const inactive = Atom.make(AsyncResult.success(undefined));
const noCreations = Atom.make<ReadonlyMap<string, number>>(new Map());

export function useAdminTeams(active = true): readonly TeamInfo[] {
  const session = useEffectSession();
  const owner = active && session?.active ? adminTeams(session) : null;
  const result = useAtomSuspense(owner?.query ?? inactive, { includeFailure: true, suspendOnWaiting: true });
  const created = useAtomValue(owner?.created ?? noCreations);
  const teams = result._tag === 'Success' && result.value?.isCurrent() ? result.value.teams : undefined;
  const rows = useMemo(() => teams?.map(team => withTeamCreationTime(team, created.get(team.teamId))) ?? [], [teams, created]);

  if (result._tag === 'Failure') {
    throw new LoadingError(() => owner?.invalidate(), undefined, { cause: Cause.squash(result.cause) });
  }

  return rows;
}
