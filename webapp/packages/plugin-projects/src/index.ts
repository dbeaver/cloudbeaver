/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import './module.js';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

export type { FolderDialogPayload, IFolderDialogResult } from './FolderDialog.js';
export const FolderDialog = importLazyComponent(() => import('./FolderDialog.js').then(module => module.FolderDialog));
export const ProjectSelect = importLazyComponent(() => import('./ProjectSelect.js').then(module => module.ProjectSelect));
