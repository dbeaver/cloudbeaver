/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext, useAtomValue } from '@effect/atom-react';
import { Option } from 'effect';
import { AsyncResult, Atom } from 'effect/reactivity';
import { useContext } from 'react';

import type { EffectSession } from '../../Effect/lifecycle/EffectSession.js';
import { useEffectApplicationSessionOwner, useEffectSession } from '../../Effect/react/useEffectSession.js';
import { serverConfigurationState } from '../state/serverConfigurationState.js';

const empty = Atom.make<string | undefined>(undefined);
const containerId = Atom.make(get => {
  const state = get(serverConfigurationState);

  return state ? Option.getOrUndefined(AsyncResult.value(get(state.query)))?.containerId : undefined;
});

export function useServerContainerIdSession(): EffectSession | null {
  const application = useEffectApplicationSessionOwner();
  const session = useEffectSession();
  const registry = useContext(RegistryContext);

  return session !== null && application?.current === session && registry === session.registry ? session : null;
}

export function useServerContainerId(): string | undefined {
  const session = useServerContainerIdSession();

  return useAtomValue(session?.active ? containerId : empty);
}
