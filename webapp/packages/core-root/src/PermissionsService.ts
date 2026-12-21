/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';

import { ServerConfigResource } from './ServerConfigResource.js';
import { ServerLicenseStatusResource } from './ServerLicenseStatusResource.js';
import { SessionPermissionsResource } from './SessionPermissionsResource.js';

export enum EPermission {}

@injectable(() => [SessionPermissionsResource, ServerConfigResource, ServerLicenseStatusResource])
export class PermissionsService {
  get publicDisabled(): boolean {
    return (
      this.serverConfigResource.configurationMode ||
      (this.serverLicenseStatusResource?.licenseRequired && !this.serverLicenseStatusResource.licenseValid)
    );
  }

  constructor(
    private readonly sessionPermissionsResource: SessionPermissionsResource,
    private readonly serverConfigResource: ServerConfigResource,
    private readonly serverLicenseStatusResource: ServerLicenseStatusResource,
  ) {}

  has(id: string): boolean {
    return this.sessionPermissionsResource.has(id);
  }

  hasAsync(id: string): Promise<boolean> {
    return this.sessionPermissionsResource.hasAsync(id);
  }

  async update(): Promise<void> {
    await this.sessionPermissionsResource.refresh();
  }
}
