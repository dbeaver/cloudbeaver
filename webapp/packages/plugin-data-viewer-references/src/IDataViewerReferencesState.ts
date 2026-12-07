/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { IDatabaseDataModel } from '@cloudbeaver/plugin-data-viewer';
import type { DataViewerReferencesDataSource } from './DataViewerReferencesDataSource.js';

export interface IDataViewerReferencesPresentationState {
  associationId: string;
  presentationId: string;
  valuePresentationId: string | null;
  readonly model: IDatabaseDataModel<DataViewerReferencesDataSource>;
}
