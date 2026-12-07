/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DataTransferImportSettings } from '@cloudbeaver/core-sdk';
import type { TransferProcessor } from '@cloudbeaver/plugin-data-export';

import type { EDataImportDialogStep } from './EDataImportDialogStep.js';

export interface IDataImportDialogState {
  step: EDataImportDialogStep;
  file: File | null;
  selectedProcessor: TransferProcessor | null;
  settings: DataTransferImportSettings;
  processorProperties?: Record<string, string | null>;
}
