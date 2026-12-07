/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';

import { adminRoleCatalog, readAdminRoles } from './Effect/state/adminRoleCatalog.js';

@injectable(() => [EffectCompatibilityBootstrap])
export class AuthRolesResource {
  constructor(private readonly runtime: EffectCompatibilityBootstrap) {}

  get data(): readonly string[] {
    const session = this.session;

    return session?.active ? session.registry.get(adminRoleCatalog('auth')).roles : [];
  }

  isOutdated(): boolean {
    const session = this.session;
    return !!session?.active && session.registry.get(adminRoleCatalog('auth')).needsRead;
  }

  load(): Promise<readonly string[]> {
    const session = this.session;

    if (!session?.active) {
      return Promise.reject(new Error('The auth role session is unavailable'));
    }

    return readAdminRoles(session, 'auth', true);
  }

  private get session() {
    return this.runtime.applicationIfInitialized?.current;
  }
}
