/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { ConnectionRequirementExecutor, ConnectionRequirementSession } from './ConnectionRequirementExecutor.js';
import type { IRequireConnectionExecutorData } from './ConnectionsManagerService.js';

export function acquireConnectionRequirementExecutor(
  registration: ApplicationRegistration,
  effects: EffectCompatibilityBootstrap,
): Context.Service.Shape<typeof ConnectionRequirementExecutor> {
  const inputs = Context.make(ConnectionRequirementSession, () => effects.applicationIfInitialized?.current);

  return Context.get(registration.acquire(ConnectionRequirementExecutor.layer, inputs), ConnectionRequirementExecutor);
}

export function acquireConnectionRequirement(
  registration: ApplicationRegistration,
  effects: EffectCompatibilityBootstrap,
): (data: IRequireConnectionExecutorData) => Promise<void> {
  const { request } = acquireConnectionRequirementExecutor(registration, effects);

  return data => Effect.runPromise(request(data));
}
