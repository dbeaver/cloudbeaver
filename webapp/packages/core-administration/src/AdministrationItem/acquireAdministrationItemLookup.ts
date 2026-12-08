/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context } from 'effect';

import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { AdministrationRegistry } from './AdministrationRegistry.js';
import type { IAdministrationItem } from './IAdministrationItem.js';

export type AdministrationItemLookup = {
  getItem(name: string, configurationWizard: boolean): IAdministrationItem | null;
};

/** A live selection read, not a render subscription or another registration store. */
export function acquireAdministrationItemLookup(registration: ApplicationRegistration): AdministrationItemLookup {
  const registry = Context.get(registration.acquire(AdministrationRegistry.layer, Context.empty()), AdministrationRegistry);

  return { getItem: registry.getItem };
}
