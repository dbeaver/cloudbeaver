/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { DEFAULT_LOCALE } from '@cloudbeaver/core-localization';
import { Option } from 'effect';
import { Atom } from 'effect/reactivity';
import { useSyncExternalStore } from 'react';

import type { SessionExpireService } from '../../SessionExpireService.js';
import { sessionPermissionPresentation } from '../state/sessionPermissionPresentation.js';
import { useEffectSession } from './useEffectSession.js';

type ExpiryReader = Pick<SessionExpireService, 'expired' | 'subscribeExpired' | 'getExpiredSnapshot'>;

const unavailable: ExpiryReader = {
  expired: true,
  getExpiredSnapshot: () => true,
  subscribeExpired: () => () => {},
};

const sessionInputs = Atom.make(get => {
  const presentation = get(sessionPermissionPresentation);
  return presentation && Option.getOrUndefined(get(presentation.inputs));
});

const defaultLocale = () => DEFAULT_LOCALE.isoCode;

export function useSessionLocale(): () => string {
  const session = useEffectSession();
  const source = useAtomValue(sessionInputs);

  return session?.active && source ? source.currentLocale : defaultLocale;
}

export function useSessionExpiry(): ExpiryReader {
  const session = useEffectSession();
  const source = useAtomValue(sessionInputs);
  const reader = session?.active && source ? source.expiry : unavailable;
  useSyncExternalStore(reader.subscribeExpired, reader.getExpiredSnapshot, reader.getExpiredSnapshot);

  return reader;
}
