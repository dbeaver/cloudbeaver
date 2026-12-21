/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause, Effect } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IObjectContainerParams, IStructContainers } from '../../ConnectionContainer.js';
import { connectionContainers } from '../state/connectionContainers.js';

const empty = Atom.make(AsyncResult.success<IStructContainers | undefined>(undefined));

export function useConnectionContainers(key: IObjectContainerParams | null): IStructContainers | undefined {
  const session = useEffectSession();
  const entry = session?.active && key ? connectionContainers(session, key) : undefined;
  const result = useAtomSuspense(entry?.demand ?? empty, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(() => entry && void Effect.runPromiseExit(entry.retry(result)), undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}
