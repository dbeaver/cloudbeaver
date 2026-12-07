/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { ResourceManagerResource } from '@cloudbeaver/core-resource-manager';

import { getResourceNodeId } from './NavNodes/getResourceNodeId.js';

@injectable(() => [ResourceManagerResource])
export class NavResourceNodeService {
  constructor(private readonly resourceManagerResource: ResourceManagerResource) {}

  async move(key: string, newKey: string): Promise<string> {
    await this.resourceManagerResource.move(key, newKey);

    return getResourceNodeId(newKey);
  }

  async read(key: string): Promise<string> {
    return await this.resourceManagerResource.readText(key);
  }

  async write(key: string, value: string) {
    await this.resourceManagerResource.writeText(key, value, true);
  }

  async setProperties(key: string, diff: Record<string, any>): Promise<Record<string, any> | null> {
    return await this.resourceManagerResource.setProperties(key, diff);
  }
}
