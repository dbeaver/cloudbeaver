/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

export * from './ResourceManagerScriptsService.js';
export type { ISaveScriptDialogResult } from './SaveScriptDialog.js';

export const SaveScriptDialog: typeof import('./SaveScriptDialog.js').SaveScriptDialog = importLazyComponent(() =>
  import('./SaveScriptDialog.js').then(m => m.SaveScriptDialog),
);

export * from './SCRIPTS_TYPE_ID.js';
export * from './ResourceManagerScriptsSettingsService.js';
