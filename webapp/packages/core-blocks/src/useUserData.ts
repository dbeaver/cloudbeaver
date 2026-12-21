/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { RegistryContext, useAtomValue } from '@effect/atom-react';
import { useContext, useEffect, useMemo, useRef } from 'react';

import { type IUserDataStorage, userPreferences } from '@cloudbeaver/core-authentication';
import { useEffectApplicationSessionOwner, useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { useActiveUser } from './Authentication/useActiveUser.js';
import { useObjectRef } from './useObjectRef.js';

export function useUserData<T extends Record<any, any>>(
  key: string,
  defaultValue: () => T,
  onUpdate?: (data: T) => void,
  validate?: (data: T) => boolean,
  storage?: IUserDataStorage,
): T {
  const optionsRef = useObjectRef({ defaultValue, onUpdate, validate });
  useActiveUser();
  const application = useEffectApplicationSessionOwner();
  const session = useEffectSession();
  const registry = useContext(RegistryContext);
  const read = useAtomValue(userPreferences);

  const active = session?.active && registry === session.registry && application?.current === session && read;
  const detached = useMemo(() => (active ? null : { key, value: optionsRef.defaultValue() }), [active, key, optionsRef]);
  const data = active ? active(key, defaultValue, validate, storage) : detached!.value;
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (active && session?.active && session.registry.get(userPreferences) === active && ref.current !== data) {
      ref.current = data;
      optionsRef.onUpdate?.(data);
    }
  }, [active, data, optionsRef, session]);

  return data;
}
