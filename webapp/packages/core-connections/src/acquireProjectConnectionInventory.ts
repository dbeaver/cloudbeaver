/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { listProjectConnections } from './bindConnectionLifecycleInputs.js';
import type { Connection, ConnectionInfoResource } from './ConnectionInfoResource.js';
import { ProjectConnectionInventory, ProjectConnectionInventoryInput } from './ProjectConnectionInventory.js';

function acquireProjectConnectionInventory(registration: ApplicationRegistration, info: ConnectionInfoResource) {
  const inputs = Context.make(ProjectConnectionInventoryInput, () => listProjectConnections(info));

  return Context.get(registration.acquire(ProjectConnectionInventory.layer, inputs), ProjectConnectionInventory);
}

export function acquireProjectConnectionList(registration: ApplicationRegistration, info: ConnectionInfoResource): () => readonly Connection[] {
  const { read } = acquireProjectConnectionInventory(registration, info);

  return () => Effect.runSync(read);
}

export function acquireHasConnectedProjectConnections(registration: ApplicationRegistration, info: ConnectionInfoResource): () => boolean {
  const { hasConnected } = acquireProjectConnectionInventory(registration, info);

  return () => Effect.runSync(hasConnected);
}
