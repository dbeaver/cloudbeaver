/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext } from '@effect/atom-react';
import type { Context } from 'effect';
import type { PropsWithChildren } from 'react';

import type { EffectRuntimeService } from '../lifecycle/EffectRuntimeService.js';
import { EffectSessionProvider } from './EffectSessionProvider.js';
import { EffectApplicationSessionContext } from './useEffectSession.js';

export { useEffectApplicationSessionOwner } from './useEffectSession.js';

export function EffectRuntimeProvider({
  application,
  children,
  fallback,
  errorSlot,
}: PropsWithChildren<{
  application: Context.Service.Shape<typeof EffectRuntimeService>;
  fallback?: React.ReactNode;
  errorSlot?: (error: unknown) => React.ReactNode;
}>): React.JSX.Element {
  return (
    <EffectApplicationSessionContext.Provider value={application}>
      <RegistryContext.Provider value={application.registry}>
        <EffectSessionProvider session={application.session} fallback={fallback} errorSlot={errorSlot}>
          {children}
        </EffectSessionProvider>
      </RegistryContext.Provider>
    </EffectApplicationSessionContext.Provider>
  );
}
