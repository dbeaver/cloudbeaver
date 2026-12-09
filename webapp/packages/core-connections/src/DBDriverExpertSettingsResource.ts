/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { CachedMapResource, isResourceAlias, ResourceKeyUtils, type ResourceKey } from '@cloudbeaver/core-resource';
import type { GraphQLService } from '@cloudbeaver/core-sdk';
import type { SessionDataResource } from '@cloudbeaver/core-root';

import type { DBDriverResource, DriverPropertyInfo } from './DBDriverResource.js';

export class DBDriverExpertSettingsResource extends CachedMapResource<string, DriverPropertyInfo[]> {
  readonly releaseListeners: () => void;
  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly dbDriverResource: DBDriverResource,
    private readonly sessionDataResource: SessionDataResource,
  ) {
    super();

    const stopOutdate = this.sessionDataResource.subscribeOutdate(this);
    const stopSync = this.sync(this.dbDriverResource);
    const onDeleted = this.delete.bind(this);
    this.dbDriverResource.onItemDelete.addHandler(onDeleted);
    this.releaseListeners = () => {
      this.dbDriverResource.onItemDelete.removeHandler(onDeleted);
      stopSync();
      stopOutdate();
    };
  }

  protected async loader(originalKey: ResourceKey<string>): Promise<Map<string, DriverPropertyInfo[]>> {
    if (isResourceAlias(originalKey)) {
      throw new Error('Aliases not supported by this resource.');
    }

    const values: DriverPropertyInfo[][] = [];

    await ResourceKeyUtils.forEachAsync(originalKey, async key => {
      const { drivers } = await this.graphQLService.sdk.getDriverExpertProperties({ driverId: key });

      if (drivers.length === 0) {
        throw new Error('Driver not found');
      }

      const driver = drivers[0]!;

      values.push(driver.expertSettingsProperties);
    });

    this.set(ResourceKeyUtils.toList(originalKey), values);

    return this.data;
  }

  protected validateKey(key: string): boolean {
    return typeof key === 'string';
  }
}
