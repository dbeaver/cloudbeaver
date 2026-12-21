/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect } from 'effect';

import type { NotificationService } from '@cloudbeaver/core-events';
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import type { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';

import { bindConnectionLifecycleInputs } from './bindConnectionLifecycleInputs.js';
import type { IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import type { ConnectionInfoResource } from './ConnectionInfoResource.js';
import { ConnectionLifecycleEvents, ConnectionLifecycleInputs } from './ConnectionLifecycleEvents.js';

export interface IConnectionLifecycleActions {
  closeConnection(key: IConnectionInfoParams): Promise<void>;
  closeAllConnections(): Promise<void>;
  deleteConnection(key: IConnectionInfoParams): Promise<boolean>;
}

export function acquireConnectionLifecycle(
  registration: ApplicationRegistration,
  info: ConnectionInfoResource,
  notifications: NotificationService,
  effects: EffectCompatibilityBootstrap,
): Context.Service.Shape<typeof ConnectionLifecycleEvents> {
  const inputs = Context.make(ConnectionLifecycleInputs, bindConnectionLifecycleInputs(info, notifications, effects));

  return Context.get(registration.acquire(ConnectionLifecycleEvents.layer, inputs), ConnectionLifecycleEvents);
}

export function acquireConnectionLifecycleActions(
  registration: ApplicationRegistration,
  info: ConnectionInfoResource,
  notifications: NotificationService,
  effects: EffectCompatibilityBootstrap,
): IConnectionLifecycleActions {
  const lifecycle = acquireConnectionLifecycle(registration, info, notifications, effects);

  return {
    closeConnection: key => Effect.runPromise(lifecycle.closeConnection(key)),
    closeAllConnections: () => Effect.runPromise(lifecycle.closeAllConnections()),
    deleteConnection: key => Effect.runPromise(lifecycle.deleteConnection(key)),
  };
}
