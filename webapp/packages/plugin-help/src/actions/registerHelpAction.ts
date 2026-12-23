/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { action } from 'mobx';
import type { SkipNavService } from '@cloudbeaver/core-app';
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import type { CommonDialogService } from '@cloudbeaver/core-dialogs';
import type { ActionService } from '@cloudbeaver/core-view';

import { ACTION_APP_HELP } from './ACTION_APP_HELP.js';

const ShortcutsDialog = importLazyComponent(() => import('../Shortcuts/ShortcutsDialog.js').then(m => m.ShortcutsDialog));

export function registerHelpAction(actions: ActionService, skipNav: SkipNavService, dialogs: CommonDialogService): void {
  actions.addHandler({
    id: ACTION_APP_HELP.id,
    actions: [ACTION_APP_HELP],
    handler: action(async () => {
      await dialogs.open(ShortcutsDialog, undefined);
    }),
  });

  skipNav.addAction(ACTION_APP_HELP);
}
