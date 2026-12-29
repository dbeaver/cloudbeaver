/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, ModuleRegistry } from '@cloudbeaver/core-di';

import { NotebookEditorBootstrap } from './NotebookEditorBootstrap.js';
import { NotebookEditorService } from './NotebookEditorService.js';
import { NotebookEditorView } from './NotebookEditorView.js';
import { NotebookExecutionService } from './NotebookExecutionService.js';
import { NotebookTabService } from './NotebookTabService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-notebook-editor',
  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Bootstrap, NotebookEditorBootstrap)
      .addSingleton(NotebookEditorService)
      .addSingleton(NotebookEditorView)
      .addSingleton(NotebookExecutionService)
      .addSingleton(NotebookTabService);
  },
});
