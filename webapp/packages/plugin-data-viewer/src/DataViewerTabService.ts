/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Scope } from 'effect';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { ConnectionInfo, type ConnectionInfoResource, ConnectionManagement, type ConnectionsManagerService, type IConnectionExecutorData } from '@cloudbeaver/core-connections';
import { Notifications, type NotificationService } from '@cloudbeaver/core-events';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { type INodeNavigationData, NavNodeManagement, type NavNodeManagerService } from '@cloudbeaver/core-navigation-tree';
import { resourceKeyList } from '@cloudbeaver/core-resource';
import { type ITab, NavigationTabRegistry, type NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';
import {
  DatabaseObjectPages,
  type DBObjectPageService,
  type IObjectViewerTabState,
  isObjectViewerTab,
  type ObjectPage,
  ObjectViewerTabs,
  type ObjectViewerTabService,
} from '@cloudbeaver/plugin-object-viewer';

import type { IDataViewerPageState } from './IDataViewerPageState.js';
import { TableViewerStorage, type TableViewerStorageService } from './TableViewer/TableViewerStorageService.js';

const DataViewerTab = importLazyComponent(() => import('./DataViewerPage/DataViewerTab.js').then(module => module.DataViewerTab));
const DataViewerPanel = importLazyComponent(() => import('./DataViewerPage/DataViewerPanel.js').then(module => module.DataViewerPanel));

export class DataViewerTabService {
  static readonly acquire = Effect.gen(function* acquireDataViewerTabs() {
    const navigation = yield* NavNodeManagement;
    const objects = yield* ObjectViewerTabs;
    const pages = yield* DatabaseObjectPages;
    const notifications = yield* Notifications;
    const management = yield* ConnectionManagement;
    const navigationTabs = yield* NavigationTabRegistry;
    const connectionInfo = yield* ConnectionInfo;
    const storage = yield* TableViewerStorage;
    const scope = yield* Effect.scope;

    return yield* Effect.cached(
      Effect.acquireRelease(
        Effect.gen(function* makeDataViewerTabService() {
          const manager = yield* navigation;
          const objectTabs = yield* objects;
          const notificationService = yield* notifications.service;
          const connectionManager = yield* management.service;
          const tabs = yield* navigationTabs;
          const connections = yield* connectionInfo.resource;

          return new DataViewerTabService(manager, objectTabs, pages, notificationService, connectionManager, tabs, connections, storage);
        }),
        tabs => Effect.sync(() => tabs.releaseListeners()),
      ).pipe(Scope.provide(scope)),
    );
  });

  readonly page: ObjectPage<IDataViewerPageState>;
  private readonly onDisconnect = this.disconnectHandler.bind(this);
  private readonly onNavigate = this.navigationHandler.bind(this);

  constructor(
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly objectViewerTabService: ObjectViewerTabService,
    private readonly dbObjectPageService: DBObjectPageService,
    private readonly notificationService: NotificationService,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly tableViewerStorageService: TableViewerStorageService,
  ) {
    this.page = this.dbObjectPageService.register({
      key: 'data_viewer_data',
      priority: 2,
      order: 2,
      getTabComponent: () => DataViewerTab,
      getPanelComponent: () => DataViewerPanel,
      onRestore: this.handleTabRestore.bind(this),
      onUnload: this.handleTabClose.bind(this),
      canClose: this.handleTabCanClose.bind(this),
      onClose: this.handleTabClose.bind(this),
    });
  }

  register() {
    this.connectionsManagerService.onDisconnect.addHandler(this.onDisconnect);
  }

  registerTabHandler(): void {
    this.navNodeManagerService.navigator.addHandler(this.onNavigate);
  }

  private releaseListeners(): void {
    this.navNodeManagerService.navigator.removeHandler(this.onNavigate);
    this.connectionsManagerService.onDisconnect.removeHandler(this.onDisconnect);
  }

  private async disconnectHandler(data: IConnectionExecutorData, contexts: IExecutionContextProvider<IConnectionExecutorData>) {
    const connectionsKey = resourceKeyList(data.connections);
    const tabs = Array.from(
      this.navigationTabsService.findTabs(
        isObjectViewerTab(tab => {
          if (!tab.handlerState.connectionKey) {
            return false;
          }

          return this.connectionInfoResource.isIntersect(connectionsKey, tab.handlerState.connectionKey);
        }),
      ),
    );

    for (const tab of tabs) {
      if (data.state === 'before') {
        const canDisconnect = await this.handleTabCanClose(tab);

        if (!canDisconnect) {
          ExecutorInterrupter.interrupt(contexts);
          return;
        }
      } else if (isObjectViewerTab(tab) && tab.handlerState.tableId) {
        await this.disposeTableModel(tab.handlerState.tableId);
      }
    }
  }

  private async navigationHandler(data: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>) {
    try {
      const { nodeInfo, tabInfo, initTab, trySwitchPage } = contexts.getContext(this.objectViewerTabService.objectViewerTabContext);

      const node = await this.navNodeManagerService.loadNode(nodeInfo);

      if (!this.navNodeManagerService.isNodeHasData(node)) {
        return;
      }

      await initTab();

      if (tabInfo.isNewlyCreated) {
        trySwitchPage(this.page, {
          resultIndex: 0,
          presentationId: '',
          valuePresentationId: null,
          persistedState: {},
        });
      }
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Data Editor Error', 'Error in Data Editor while processing action with database node');
    }
  }

  private handleTabRestore(tab: ITab<IObjectViewerTabState>) {
    return true;
  }

  private async handleTabCanClose(tab: ITab<IObjectViewerTabState>): Promise<boolean> {
    const model = this.tableViewerStorageService.get(tab.handlerState.tableId || '');

    if (model) {
      return await model.source.canSafelyDispose();
    }

    return true;
  }

  private async handleTabClose(tab: ITab<IObjectViewerTabState>) {
    if (tab.handlerState.tableId) {
      await this.disposeTableModel(tab.handlerState.tableId);
    }
  }

  private async disposeTableModel(tableId: string) {
    if (tableId) {
      const model = this.tableViewerStorageService.get(tableId);

      if (model) {
        await model.dispose();
        this.tableViewerStorageService.remove(tableId);
      }
    }
  }
}

export class DataViewerTabs extends Context.Service<DataViewerTabs, Effect.Effect<DataViewerTabService>>()('@cloudbeaver/plugin-data-viewer/DataViewerTabs') {
  static readonly layer = Layer.effect(DataViewerTabs, DataViewerTabService.acquire);
}
