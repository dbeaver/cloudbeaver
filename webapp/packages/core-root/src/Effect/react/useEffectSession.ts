/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context } from 'effect';
import { createContext, useContext } from 'react';

import type { EffectRuntimeService } from '../lifecycle/EffectRuntimeService.js';
import type { EffectSession } from '../lifecycle/EffectSession.js';

type CurrentSessionOwner = Pick<Context.Service.Shape<typeof EffectRuntimeService>, 'current'>;

export const EffectSessionContext = createContext<EffectSession | null>(null);
export const EffectApplicationSessionContext = createContext<CurrentSessionOwner | null>(null);

export function useEffectSession(): EffectSession | null {
  return useContext(EffectSessionContext);
}

export function useEffectApplicationSessionOwner(): CurrentSessionOwner | null {
  return useContext(EffectApplicationSessionContext);
}
