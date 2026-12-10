/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { type DataTransferDefaultExportSettings, GraphQLService } from '@cloudbeaver/core-sdk';

export class DefaultExportOutputSettingsResource extends CachedDataResource<DataTransferDefaultExportSettings | null> {
  static readonly inject = [GraphQLService] as const;

  constructor(private readonly graphQLService: GraphQLService) {
    super(() => null);
  }

  async loader() {
    return (await this.graphQLService.sdk.getDataTransferDefaultParameters()).settings;
  }
}
