/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { inject } from '@cloudbeaver/core-di';
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type DataTransferDefaultExportSettings, GraphQLService } from '@cloudbeaver/core-sdk';

export class DefaultExportOutputSettingsResource extends CachedDataResource<DataTransferDefaultExportSettings | null> {
  private readonly graphQLService = inject(GraphQLService);

  constructor() {
    super(() => null);
  }

  async loader() {
    return (await this.graphQLService.sdk.getDataTransferDefaultParameters()).settings;
  }
}
