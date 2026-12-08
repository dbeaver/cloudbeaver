/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { IObjectPropertyInfo } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';

import { readSystemInformation, systemInformationSnapshot, type SystemInformationReadAccess } from './systemInformationQuery.js';

const empty: IObjectPropertyInfo[] = [];

export function useSystemInformation(access: SystemInformationReadAccess): IObjectPropertyInfo[] {
  const session = useEffectSession();
  const snapshot = useAtomValue(systemInformationSnapshot);

  if (!session?.active || !access.canLoad()) {
    return empty;
  }

  if (snapshot.failure) {
    throw new LoadingError(
      () => {
        if (session.active && session.registry.get(systemInformationSnapshot).failure === snapshot.failure) {
          void readSystemInformation(session, access, true).catch(() => {});
        }
      },
      undefined,
      { cause: Cause.squash(snapshot.failure) },
    );
  }

  if (!snapshot.loaded && (snapshot.needsRead || snapshot.waiting)) {
    throw Promise.resolve()
      .then(() => readSystemInformation(session, access))
      .catch(() => {});
  }

  return snapshot.properties;
}
