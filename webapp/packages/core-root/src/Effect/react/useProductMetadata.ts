/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useService } from '@cloudbeaver/core-di';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import { SessionExpireService } from '../../SessionExpireService.js';
import { ProductMetadataAccess } from '../compatibility/ProductMetadataAccess.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import { type ProductInfo, productMetadataSnapshot } from '../state/productMetadataState.js';
import { useEffectSession } from './useEffectSession.js';

export type ProductMetadataExpirySource = Pick<SessionExpireService, 'getExpiredSnapshot' | 'subscribeExpired'>;
export type ProductMetadataReader = Pick<ProductMetadataAccess, 'read'>;

export function useProductMetadata(): () => ProductInfo | null {
  const session = useEffectSession();
  const access = useService(ProductMetadataAccess);
  const sessionExpireService = useService(SessionExpireService);
  const readExpired = useCallback(() => sessionExpireService.expired, [sessionExpireService]);

  return useProductMetadataReader(session, access, readExpired);
}

export function useBoundProductMetadata(expiry: ProductMetadataExpirySource): () => ProductInfo | null {
  const session = useEffectSession();
  const access = useService(ProductMetadataAccess);

  return useProductMetadataWithExpiry(session, access, expiry);
}

export function useProductMetadataWith(access: ProductMetadataReader, expiry: ProductMetadataExpirySource): () => ProductInfo | null {
  const session = useEffectSession();

  return useProductMetadataWithExpiry(session, access, expiry);
}

function useProductMetadataWithExpiry(
  session: EffectSession | null,
  access: ProductMetadataReader,
  expiry: ProductMetadataExpirySource,
): () => ProductInfo | null {
  const expired = useSyncExternalStore(expiry.subscribeExpired, expiry.getExpiredSnapshot, expiry.getExpiredSnapshot);

  return useProductMetadataReader(session, access, expiry.getExpiredSnapshot, expired);
}

function useProductMetadataReader(
  session: EffectSession | null,
  access: ProductMetadataReader,
  readExpired: () => boolean,
  expired?: boolean,
): () => ProductInfo | null {
  const snapshot = useAtomValue(productMetadataSnapshot);
  const failure = useMemo(() => {
    const result = snapshot.result;

    if (!session?.active || snapshot.outdated || result._tag !== 'Failure' || result.waiting) {
      return null;
    }

    return new LoadingError(
      () => {
        if (session.active && !readExpired() && session.registry.get(productMetadataSnapshot) === snapshot) {
          void access.read(session, true).catch(() => {});
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }, [access, readExpired, session, snapshot]);

  useEffect(() => {
    if (session?.active && !expired && !readExpired() && snapshot.outdated) {
      void access.read(session).catch(() => {});
    }
  }, [access, expired, readExpired, session, snapshot]);

  return () => {
    if (!session?.active) {
      return null;
    }

    if (failure) {
      throw failure;
    }

    if (!readExpired() && snapshot.data === null && (snapshot.outdated || snapshot.result.waiting)) {
      throw access.read(session).catch(() => {});
    }

    return snapshot.data;
  };
}
