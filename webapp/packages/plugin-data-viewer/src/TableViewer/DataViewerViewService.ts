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

export class DataViewerViewService extends View<ITab> {
  constructor(private readonly navigationTabsService: NavigationTabsService) {
    super();
    this.registerAction(ACTION_UNDO, ACTION_REDO, ACTION_SAVE);
  }

  getView(): IActiveView<ITab> | null {
    return this.navigationTabsService.getView();
  }
}

export class DataViewerActiveView extends Context.Service<DataViewerActiveView, Effect.Effect<DataViewerViewService>>()(
  '@cloudbeaver/plugin-data-viewer/DataViewerActiveView',
) {
  static readonly layer = Layer.effect(
    DataViewerActiveView,
    Effect.gen(function* makeDataViewerActiveView() {
      const tabs = yield* NavigationTabRegistry;

      return yield* Effect.cached(Effect.map(tabs, navigationTabs => new DataViewerViewService(navigationTabs)));
    }),
  );
}
