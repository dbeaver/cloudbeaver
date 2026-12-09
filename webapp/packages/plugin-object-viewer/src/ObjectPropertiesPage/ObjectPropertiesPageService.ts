/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { type INodeNavigationData, NavNodeManagement, type NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { importLazyComponent } from '@cloudbeaver/core-blocks';

import { DatabaseObjectPages, type DBObjectPageService } from '../ObjectPage/DBObjectPageService.js';
import type { ObjectPage } from '../ObjectPage/ObjectPage.js';
import { ObjectViewerTabs, type ObjectViewerTabService } from '../ObjectViewerTabService.js';

const ObjectPropertiesPagePanel = importLazyComponent(() => import('./ObjectPropertiesPagePanel.js').then(m => m.ObjectPropertiesPagePanel));
const ObjectPropertiesPageTab = importLazyComponent(() => import('./ObjectPropertiesPageTab.js').then(m => m.ObjectPropertiesPageTab));

export class ObjectPropertiesPageService {
  static readonly acquire = Effect.gen(function* acquireObjectPropertiesPage() {
    const navigation = yield* NavNodeManagement;
    const notifications = yield* Notifications;
    const tabs = yield* ObjectViewerTabs;
    const pages = yield* DatabaseObjectPages;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeObjectPropertiesPageService() {
          const manager = yield* navigation;
          const notificationService = yield* notifications.service;
          const objectTabs = yield* tabs;

          return new ObjectPropertiesPageService(manager, notificationService, objectTabs, pages);
        }),
        page => Effect.sync(() => page.navNodeManagerService.navigator.removeHandler(page.onNavigate)),
      ).pipe(Scope.provide(scope)),
    );
  });

  page?: ObjectPage;
  private readonly onNavigate = this.navigationHandler.bind(this);

  constructor(
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly notificationService: NotificationService,
    private readonly objectViewerTabService: ObjectViewerTabService,
    private readonly dbObjectPageService: DBObjectPageService,
  ) {}

  registerDBObjectPage(): void {
    this.page = this.dbObjectPageService.register({
      key: 'properties',
      priority: 1,
      order: 1,
      getTabComponent: () => ObjectPropertiesPageTab,
      getPanelComponent: () => ObjectPropertiesPagePanel,
    });

    this.navNodeManagerService.navigator.addHandler(this.onNavigate);
  }

  private async navigationHandler(data: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>) {
    if (!this.page) {
      // TODO: it will be never true, because navHandler registers after page creation
      return;
    }

    try {
      const tabContext = contexts.getContext(this.objectViewerTabService.objectViewerTabContext);

      await tabContext.initTab();
      tabContext.trySwitchPage(this.page);
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Object Viewer Error', 'Error in Object Viewer while processing action with database node');
    }
  }
}

export class ObjectPropertiesPage extends Context.Service<ObjectPropertiesPage, Effect.Effect<ObjectPropertiesPageService>>()(
  '@cloudbeaver/plugin-object-viewer/ObjectPropertiesPage',
) {
  static readonly layer = Layer.effect(ObjectPropertiesPage, ObjectPropertiesPageService.acquire);
}
