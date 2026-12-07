/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DialogComponent } from '@cloudbeaver/core-dialogs';

import type { IExportContext } from '../IExportContext.js';
import { ProcessorConfigureDialog } from './ProcessorConfigureDialog.js';
import { ProcessorSelectDialog } from './ProcessorSelectDialog.js';
import { useDataExportDialog } from './useDataExportDialog.js';
import { useDefaultExportSettings } from './useDefaultExportSettings.js';

export const DataExportDialog: DialogComponent<IExportContext> = function DataExportDialog({ payload, rejectDialog }) {
  const { outputSettings } = useDefaultExportSettings();
  const dialog = useDataExportDialog(payload, outputSettings, rejectDialog);

  if (dialog.editor) {
    return <ProcessorConfigureDialog editor={dialog.editor} onClose={rejectDialog} />;
  }

  return <ProcessorSelectDialog context={payload} onSelect={dialog.selectProcessor} onClose={rejectDialog} />;
};
