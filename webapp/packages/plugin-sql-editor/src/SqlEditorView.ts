/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { ACTION_REDO, ACTION_SAVE, ACTION_UNDO, type IActiveView, View } from '@cloudbeaver/core-view';
import { type ITab, NavigationTabRegistry, type NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

import { ACTION_SQL_EDITOR_EXECUTE } from './actions/ACTION_SQL_EDITOR_EXECUTE.js';
import { ACTION_SQL_EDITOR_EXECUTE_NEW } from './actions/ACTION_SQL_EDITOR_EXECUTE_NEW.js';
import { ACTION_SQL_EDITOR_EXECUTE_SCRIPT } from './actions/ACTION_SQL_EDITOR_EXECUTE_SCRIPT.js';
import { ACTION_SQL_EDITOR_FORMAT } from './actions/ACTION_SQL_EDITOR_FORMAT.js';
import { ACTION_SQL_EDITOR_SHOW_OUTPUT } from './actions/ACTION_SQL_EDITOR_SHOW_OUTPUT.js';

export class SqlEditorView extends View<ITab> {
  constructor(private readonly navigationTabsService: NavigationTabsService) {
    super();
    this.registerAction(
      ACTION_SQL_EDITOR_EXECUTE_NEW,
      ACTION_SQL_EDITOR_EXECUTE_SCRIPT,
      ACTION_SQL_EDITOR_EXECUTE,
      ACTION_SQL_EDITOR_FORMAT,
      ACTION_UNDO,
      ACTION_REDO,
      ACTION_SQL_EDITOR_SHOW_OUTPUT,
      ACTION_SAVE,
    );
  }

  getView(): IActiveView<ITab> | null {
    return this.navigationTabsService.getView();
  }
}

export class SqlEditorActiveView extends Context.Service<SqlEditorActiveView, Effect.Effect<SqlEditorView>>()(
  '@cloudbeaver/plugin-sql-editor/SqlEditorActiveView',
) {
  static readonly layer = Layer.effect(
    SqlEditorActiveView,
    Effect.gen(function* makeSqlEditorActiveView() {
      const tabs = yield* NavigationTabRegistry;

      return yield* Effect.cached(Effect.map(tabs, navigationTabs => new SqlEditorView(navigationTabs)));
    }),
  );
}
