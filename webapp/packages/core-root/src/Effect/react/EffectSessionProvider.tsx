/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext, useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import type { Atom, AsyncResult } from 'effect/reactivity';
import type { PropsWithChildren } from 'react';

import type { EffectSession } from '../lifecycle/EffectSession.js';
import { EffectSessionContext } from './useEffectSession.js';

export function EffectSessionProvider({
  session,
  children,
  fallback,
  errorSlot,
}: PropsWithChildren<{
  session: Atom.Atom<AsyncResult.AsyncResult<EffectSession, unknown>>;
  fallback?: React.ReactNode;
  errorSlot?: (error: unknown) => React.ReactNode;
}>): React.JSX.Element {
  const current = useAtomValue(session);

  if (current._tag === 'Failure') {
    if (errorSlot) {
      return <>{errorSlot(Cause.squash(current.cause))}</>;
    }

    throw Cause.squash(current.cause);
  }

  if (current._tag !== 'Success' || current.waiting) {
    return <>{fallback}</>;
  }

  return (
    <EffectSessionContext.Provider value={current.value}>
      <RegistryContext.Provider value={current.value.registry}>{children}</RegistryContext.Provider>
    </EffectSessionContext.Provider>
  );
}
