/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';

import { AdminUserMetadataAccess } from './Effect/compatibility/AdminUserMetadataAccess.js';
import type { AdminUserMetadataValue, AdminUserMetadataValues } from './Effect/domain/AdminUserMetadata.js';

@injectable(() => [AdminUserMetadataAccess])
export class UsersMetaParametersResource {
  constructor(private readonly metadata: AdminUserMetadataAccess) {}

  get(userId: string): AdminUserMetadataValue {
    return this.metadata.get(userId);
  }

  isLoaded(userId: string): boolean {
    return this.metadata.isLoaded(userId);
  }

  isOutdated(userId: string): boolean {
    return this.metadata.isOutdated(userId);
  }

  async load(userId: string): Promise<AdminUserMetadataValue> {
    const value = await this.metadata.capture().load(userId);

    return value;
  }

  async refresh(userId: string): Promise<AdminUserMetadataValue> {
    const value = await this.metadata.capture().load(userId, true);

    return value;
  }

  async setMetaParameters(userId: string, parameters: AdminUserMetadataValues): Promise<void> {
    await this.metadata.capture().save(userId, parameters);
  }
}
