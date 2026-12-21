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

import type { IConnectionInfoParams } from '../../CONNECTION_INFO_PARAM_SCHEMA.js';
import type { IConnectionMetadataQuery } from '../state/makeConnectionMetadataQuery.js';

export function useConnectionMetadata<A>(metadata: IConnectionMetadataQuery<A>, key: IConnectionInfoParams | null): A {
  const session = useEffectSession();

  const entry = session?.active && key ? metadata.entry(session, key) : undefined;
  const result = useAtomSuspense(entry?.demand ?? metadata.empty, { includeFailure: true, suspendOnWaiting: true });

  if (result._tag === 'Failure') {
    throw new LoadingError(
      () => {
        if (entry) {
          void Effect.runPromiseExit(entry.retry(result));
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }

  return result.value;
}
