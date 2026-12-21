/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { LocalizationService } from '@cloudbeaver/core-localization';
import { LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import type { Atom } from 'effect/reactivity';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import type { ConfigurationSession } from '../../ServerConfiguration/compatibility/ConfigurationSession.js';
import type { SessionExpireService } from '../../SessionExpireService.js';
import { useSessionExpiry, useSessionLocale } from './useSessionExpiry.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';
import { type ApplicationFeature, readServerFeatures, serverFeatureCatalog } from '../state/serverFeatureCatalog.js';
import { useEffectSession } from './useEffectSession.js';

const empty: readonly ApplicationFeature[] = [];
type CatalogSnapshot = Atom.Type<typeof serverFeatureCatalog>;

export interface IServerFeatureCatalogBinding {
  readonly configuration: ConfigurationSession;
  readonly expiry: Pick<SessionExpireService, 'expired'>;
  readonly localization: Pick<LocalizationService, 'currentLanguage'>;
}

interface ICatalogOwner {
  readonly registry: EffectSession['registry'];
  readonly isActive: boolean;
}

interface ICatalogSource {
  readonly session: EffectSession;
  readonly expiry: Pick<SessionExpireService, 'expired'>;
  readonly currentLocale: () => string;
  readonly isCurrent: () => boolean;
}

export function useServerFeatureCatalog(active: boolean, owner?: ICatalogOwner): () => readonly ApplicationFeature[] {
  const session = useEffectSession();
  const sessionExpireService = useSessionExpiry();
  const currentLocale = useSessionLocale();
  const source = useMemo(
    () =>
      active && session ? { session, expiry: sessionExpireService, currentLocale, isCurrent: () => !owner || isOwnedBy(session, owner) } : undefined,
    [active, session, sessionExpireService, currentLocale, owner],
  );

  return useCatalogReader(source, useCatalogSnapshot(source));
}

export function useBoundServerFeatureCatalog(
  binding: IServerFeatureCatalogBinding | undefined,
  owner: ICatalogOwner,
): () => readonly ApplicationFeature[] {
  const source = useMemo(() => {
    if (!binding) {
      return undefined;
    }

    const { configuration, expiry, localization } = binding;
    const session = configuration.effectSession;

    return { session, expiry, currentLocale: () => localization.currentLanguage, isCurrent: () => configuration.active && isOwnedBy(session, owner) };
  }, [binding, owner]);

  return useCatalogReader(source, useCatalogSnapshot(source));
}

function useCatalogSnapshot(source: ICatalogSource | undefined): CatalogSnapshot | null {
  const subscribe = useCallback(
    (listener: () => void) => (isActive(source) ? source.session.registry.subscribe(serverFeatureCatalog, listener) : () => {}),
    [source],
  );

  const getSnapshot = useCallback(() => (isActive(source) ? source.session.registry.get(serverFeatureCatalog) : null), [source]);

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

function isOwnedBy(session: EffectSession, owner: ICatalogOwner): boolean {
  return owner.registry === session.registry && owner.isActive;
}

function isActive(source: ICatalogSource | undefined): source is ICatalogSource {
  return !!source?.session.active && source.isCurrent();
}

function useCatalogReader(source: ICatalogSource | undefined, snapshot: CatalogSnapshot | null): () => readonly ApplicationFeature[] {
  const active = isActive(source);
  const locale = active ? source.currentLocale() : undefined;
  const expired = active && source.expiry.expired;
  const result = snapshot?.result;
  const failure = useMemo(() => {
    if (!isActive(source) || result?._tag !== 'Failure' || result.waiting) {
      return null;
    }

    const { session, expiry, currentLocale } = source;

    return new LoadingError(
      () => {
        if (isActive(source) && !expiry.expired && session.registry.get(serverFeatureCatalog).result === result) {
          void readServerFeatures(session, currentLocale(), true).catch(() => {});
        }
      },
      undefined,
      { cause: Cause.squash(result.cause) },
    );
  }, [source, result]);

  useEffect(() => {
    if (
      !snapshot?.needsRead ||
      snapshot.result.waiting ||
      expired ||
      locale === undefined ||
      !isActive(source) ||
      source.expiry.expired ||
      source.currentLocale() !== locale
    ) {
      return;
    }

    const current = source.session.registry.get(serverFeatureCatalog);

    if (current.needsRead && !current.result.waiting) {
      void readServerFeatures(source.session, locale).catch(() => {});
    }
  }, [source, locale, expired, snapshot]);

  return () => {
    if (!isActive(source) || !snapshot) {
      return empty;
    }

    if (failure) {
      throw failure;
    }

    if (!source.expiry.expired && !snapshot.loaded && (snapshot.needsRead || snapshot.result.waiting)) {
      throw readServerFeatures(source.session, source.currentLocale()).catch(() => {});
    }

    return snapshot.features;
  };
}
