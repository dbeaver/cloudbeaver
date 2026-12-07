/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ConnectionInfoResource } from '@cloudbeaver/core-connections';

interface IConfirmedGrantChange {
  readonly change: 'revoke' | 'grant';
  readonly ids: readonly string[];
}

export class SubjectConnectionGrantSaveFailed extends Error {
  constructor(
    readonly confirmed: readonly IConfirmedGrantChange[],
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : 'The subject connection grant edit did not finish', { cause });
  }
}

export async function saveSubjectConnectionGrants({
  connections,
  projectId,
  subjectId,
  revoke,
  grant,
  isCurrent,
  readConfirmed,
  acknowledge,
}: {
  connections: ConnectionInfoResource;
  projectId: string;
  subjectId: string;
  revoke: readonly string[];
  grant: readonly string[];
  isCurrent: () => boolean;
  readConfirmed: (isCurrent: () => boolean) => Promise<ReadonlySet<string>>;
  acknowledge: (change: 'revoke' | 'grant', ids: readonly string[]) => void;
}): Promise<void> {
  if (!revoke.length && !grant.length) {
    return;
  }

  const lifetime = connections.captureConnectionAccessScope();
  const current = () => lifetime.current() && isCurrent();
  const confirmed = await readConfirmed(current);
  const completed: IConfirmedGrantChange[] = [];

  try {
    for (const [change, ids] of [
      ['revoke', revoke],
      ['grant', grant],
    ] as const) {
      if (!current()) {
        throw new Error('The subject connection grant edit was superseded');
      }

      if (!ids.length) {
        continue;
      }

      const pending = ids.filter(id => confirmed.has(id) === (change === 'revoke'));

      if (pending.length) {
        await connections.captureConnectionAccessChange(projectId, pending, [subjectId], change).run(current);
      }

      completed.push({ change, ids: [...ids] });

      if (!current()) {
        throw new Error('The original grant form is no longer current');
      }

      acknowledge(change, ids);
    }
  } catch (cause) {
    if (!completed.length) {
      throw cause;
    }

    throw new SubjectConnectionGrantSaveFailed(completed, cause);
  }
}
