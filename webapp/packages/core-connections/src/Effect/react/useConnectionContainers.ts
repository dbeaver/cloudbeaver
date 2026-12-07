/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomSuspense } from '@effect/atom-react';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';

import type { IObjectContainerParams, IStructContainers } from '../../ConnectionContainer.js';
import { ConnectionContainers } from '../compatibility/ConnectionContainers.js';

const empty = Atom.make(AsyncResult.success<IStructContainers | undefined>(undefined));

export function useConnectionContainers(key: IObjectContainerParams | null): IStructContainers | undefined {
  const session = useEffectSession();
  const containers = useService(ConnectionContainers);
  const entry = session?.active && key ? containers.forConnection(session, key) : undefined;
  const result = useAtomSuspense(entry?.demand ?? empty, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(() => void entry?.load(true).catch(() => {}), undefined, { cause: Cause.squash(result.cause) });
  }

  return result.value;
}
