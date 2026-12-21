/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { useCallback, useEffect, useMemo } from 'react';

import { useSessionExpiry, useSessionLocale } from './useSessionExpiry.js';
import { type ProductInfo, productMetadataSnapshot, readProductMetadata } from '../state/productMetadataState.js';
import { useEffectApplicationSessionOwner, useEffectSession } from './useEffectSession.js';

export function useProductMetadata(): () => ProductInfo | null {
  const session = useEffectSession();
  const application = useEffectApplicationSessionOwner();
  const expiry = useSessionExpiry();
  const currentLocale = useSessionLocale();
  const current = useCallback(() => isCurrent(application, session), [application, session]);
  const admitted = useCallback(() => current() && !expiry.expired, [current, expiry]);
  const expired = expiry.expired;
  const snapshot = useAtomValue(productMetadataSnapshot);
  const failure = useMemo(() => {
    const result = snapshot.result;

    if (!session || !current() || snapshot.outdated || result._tag !== 'Failure' || result.waiting) {
      return null;
    }

    return new LoadingError(
      () => {
        if (admitted() && session.registry.get(productMetadataSnapshot) === snapshot) {
          void readProductMetadata(session, currentLocale(), true, admitted).catch(() => {});
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }, [admitted, current, currentLocale, session, snapshot]);

  useEffect(() => {
    if (session && !expired && admitted() && snapshot.outdated) {
      void readProductMetadata(session, currentLocale(), false, admitted).catch(() => {});
    }
  }, [admitted, currentLocale, expired, session, snapshot]);

  return () => {
    if (!session || !current()) {
      return null;
    }

    if (failure) {
      throw failure;
    }

    if (admitted() && snapshot.data === null && (snapshot.outdated || snapshot.result.waiting)) {
      throw readProductMetadata(session, currentLocale(), false, admitted).catch(() => {});
    }

    return snapshot.data;
  };
}

function isCurrent(application: ReturnType<typeof useEffectApplicationSessionOwner>, session: ReturnType<typeof useEffectSession>): boolean {
  return !!session?.active && application?.current === session;
}
