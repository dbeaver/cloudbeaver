/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import {
  type ConnectionExecutionContexts,
  ConnectionInfoActiveProjectKey,
  type ConnectionInfoResource,
  connectionProvider,
  createConnectionParam,
  executionContextProvider,
  type IConnectionInfoParams,
  isConnectionInfoParamEqual,
  objectCatalogProvider,
  objectSchemaProvider,
} from '@cloudbeaver/core-connections';
import type { NotificationService } from '@cloudbeaver/core-events';
import type { IExecutionContextProvider, IExecutorHandler, IExecutorHandlersCollection, ISyncContextLoader } from '@cloudbeaver/core-executor';
import {
  type INavNodeRenameData,
  type INodeNavigationData,
  isConnectionFolder,
  type NavNodeManagerService,
  type NavTreeResource,
  NODE_PATH_PREFIX,
  NodeManagerUtils,
  objectNavNodeProvider,
} from '@cloudbeaver/core-navigation-tree';
import { projectProvider } from '@cloudbeaver/core-projects';
import { type ResourceKey, resourceKeyList, type ResourceKeySimple, ResourceKeyUtils } from '@cloudbeaver/core-resource';
import type { ITab, NavigationTabsService, TabHandler } from '@cloudbeaver/plugin-navigation-tabs';
import type { ConnectionNavNodeService } from '@cloudbeaver/plugin-connections';

import type { IObjectViewerTabContext } from './IObjectViewerTabContext.js';
import type { IObjectViewerTabState } from './IObjectViewerTabState.js';
import type { DBObjectPageService } from './ObjectPage/DBObjectPageService.js';
import type { ObjectPage } from './ObjectPage/ObjectPage.js';
import { objectViewerTabHandlerKey } from './objectViewerTabHandlerKey.js';

const ObjectViewerPanel = importLazyComponent(() => import('./ObjectViewerPanel/ObjectViewerPanel.js').then(m => m.ObjectViewerPanel));
const ObjectViewerTab = importLazyComponent(() => import('./ObjectViewerTab.js').then(m => m.ObjectViewerTab));

export class ObjectViewerTabService {
  readonly tabHandler: TabHandler<IObjectViewerTabState>;
  private readonly releaseHandlers: Array<() => void> = [];
  private retired = false;

  constructor(
    private readonly navNodeManagerService: NavNodeManagerService,
    private readonly dbObjectPageService: DBObjectPageService,
    private readonly notificationService: NotificationService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly connectionNavNodeService: ConnectionNavNodeService,
    private readonly navTreeResource: NavTreeResource,
    private readonly connectionExecutionContexts: ConnectionExecutionContexts,
  ) {
    this.tabHandler = this.navigationTabsService.registerTabHandler<IObjectViewerTabState>({
      key: objectViewerTabHandlerKey,
      getTabComponent: () => ObjectViewerTab,
      getPanelComponent: () => ObjectViewerPanel,
      onRestore: this.restoreObjectTab.bind(this),
      onSelect: tab => this.navigationTabsService.batchTabUpdates(() => this.selectObjectTab(tab)),
      onClose: this.closeObjectTab.bind(this),
      canClose: this.canCloseObjectTab.bind(this),
      onUnload: this.unloadObjectTab.bind(this),

      extensions: [
        projectProvider(this.getProject.bind(this)),
        objectNavNodeProvider(this.getNavNode.bind(this)),
        connectionProvider(this.getConnection.bind(this)),
        objectCatalogProvider(this.getDBObjectCatalog.bind(this)),
        objectSchemaProvider(this.getDBObjectSchema.bind(this)),
        executionContextProvider(
          this.getExecutionContext.bind(this),
          () => (session, listener) => this.connectionExecutionContexts.subscribeInventory(session, listener),
        ),
      ],
    });
  }

  registerTabHandler(): void {
    if (!this.isCurrent() || this.releaseHandlers.length > 0) {
      return;
    }

    this.retainHandler(this.navNodeManagerService.onCanOpen, this.canOpenHandler.bind(this));
    this.retainHandler(this.navNodeManagerService.navigator, this.navigationHandler.bind(this));
    this.retainHandler(this.navNodeManagerService.navigator, this.navigationPostHandler.bind(this), true);
    this.retainHandler(this.connectionInfoResource.onItemUpdate, key =>
      this.navigationTabsService.batchTabUpdates(() => this.updateConnectionTabs(key)),
    );

    this.retainHandler(this.connectionInfoResource.onItemDelete, this.closeConnectionTabs.bind(this));
    this.retainHandler(this.navTreeResource.onItemDelete, this.removeTabs.bind(this));
    this.retainHandler(this.navTreeResource.onNodeRename, this.handleNodeRename.bind(this));
  }

  retire(): void {
    if (this.retired) {
      return;
    }

    this.retired = true;
    const failures: unknown[] = [];

    for (const release of this.releaseHandlers.splice(0).reverse()) {
      try {
        release();
      } catch (error) {
        failures.push(error);
      }
    }

    try {
      this.navigationTabsService.retireTabHandler(this.tabHandler);
    } catch (error) {
      failures.push(error);
    }

    if (failures.length > 0) {
      throw new AggregateError(failures, 'Object Viewer tab registration cleanup failed');
    }
  }

  private readonly isCurrent = () => !this.retired && this.navigationTabsService.getTabHandler(this.tabHandler.key) === this.tabHandler;

  private isCurrentTab(tab: ITab): boolean {
    return this.isCurrent() && this.navigationTabsService.getTab(tab.id) === tab;
  }

  private retainHandler<T>(executor: IExecutorHandlersCollection<T>, handler: IExecutorHandler<T>, post = false): void {
    if (!this.isCurrent()) {
      return;
    }

    const current: IExecutorHandler<T> = (data, contexts) => {
      if (this.isCurrent()) {
        return handler(data, contexts);
      }
    };

    if (post) {
      this.releaseHandlers.push(() => executor.removePostHandler(current));
      executor.addPostHandler(current);
    } else {
      this.releaseHandlers.push(() => executor.removeHandler(current));
      executor.addHandler(current);
    }
  }

  private handleNodeRename(data: INavNodeRenameData, contexts: IExecutionContextProvider<INavNodeRenameData>) {
    this.navigationTabsService.batchTabUpdates(() => {
      const context = contexts.getContext(this.objectViewerTabContext);

      if (context.tab) {
        this.navigationTabsService.mutateTab(context.tab, tab => {
          tab.handlerState.objectId = data.newNodeId;
        });
      }
    });
  }

  private async unloadObjectTab(tab: ITab<IObjectViewerTabState>) {
    // TODO: we need to call unloadPages, but it's not implemented in the DBObjectPageService
    await this.closeObjectTab(tab);
  }

  isPageActive(tab: ITab<IObjectViewerTabState>, page: ObjectPage): boolean {
    return tab.handlerState.pageId === page.key;
  }

  objectViewerTabContext: ISyncContextLoader<IObjectViewerTabContext, INodeNavigationData> = (contexts, data) => {
    const { isCurrent } = this;
    const tabInfo = contexts.getContext(this.navigationTabsService.navigationTabContext);
    const nodeInfo = contexts.getContext(this.navNodeManagerService.navigationNavNodeContext);

    // check if tab already exist for object
    const tab = this.isCurrent()
      ? this.navigationTabsService.findTab(isObjectViewerTab(tab => tab.handlerState.objectId === nodeInfo.nodeId))
      : undefined;

    if (tab) {
      this.navigationTabsService.mutateTab(tab, current => {
        current.handlerState.tabIcon = nodeInfo.icon;
        current.handlerState.tabTitle = nodeInfo.name;
      });

      tabInfo.registerTab(tab);
    }

    const isSupported = (): boolean => {
      if (!this.isCurrent()) {
        return false;
      }

      const node = this.navTreeResource.getNode(data.nodeId);

      return NodeManagerUtils.isDatabaseObject(data.nodeId) && !isConnectionFolder(node);
    };

    if (isSupported()) {
      nodeInfo.markOpen();
    }

    const initTab = async (): Promise<ITab<IObjectViewerTabState> | null> => {
      if (!this.isCurrent()) {
        return null;
      }

      if (!tabInfo.tab && isSupported()) {
        const connection = await contexts.getContext(this.connectionNavNodeService.navigationNavNodeConnectionContext);

        if (!this.isCurrent()) {
          return null;
        }

        tabInfo.openNewTab<IObjectViewerTabState>({
          projectId: nodeInfo.projectId ?? null,
          handlerId: objectViewerTabHandlerKey,
          handlerState: {
            projectId: nodeInfo.projectId,
            connectionKey: connection && createConnectionParam(connection),
            objectId: nodeInfo.nodeId,
            parentId: nodeInfo.parentId,
            parents: nodeInfo.getParents(),
            folderId: nodeInfo.folderId,
            pageId: '',
            childrenError: false,
            error: false,
            pagesState: {},
            tabIcon: nodeInfo.icon,
            tabTitle: nodeInfo.name,
          },
        });

        return tabInfo.tab;
      }

      return tabInfo.tab;
    };

    const getPage = () => {
      if (!this.isCurrent() || !tabInfo.tab) {
        return;
      }

      const pageId = (tabInfo.tab.handlerState as IObjectViewerTabState | undefined)?.pageId;

      if (!pageId) {
        return;
      }

      return this.dbObjectPageService.getPage(pageId);
    };

    let tabToSwitch: {
      page: ObjectPage<any> | undefined;
      state?: any;
    } = {
      page: getPage(),
    };

    const canSwitchPage = (page: ObjectPage<any>) =>
      this.isCurrent() && (!tabToSwitch.page || this.dbObjectPageService.canSwitchPage(tabToSwitch.page, page));

    const trySwitchPage = <T>(page: ObjectPage<T>, state?: T) => {
      if (canSwitchPage(page)) {
        tabToSwitch = {
          page,
          state,
        };

        return true;
      }

      return false;
    };

    const switchPage = <T>(page?: ObjectPage<T>, state?: T) => {
      if (!this.isCurrent() || !tabInfo.tab || (!page && !tabToSwitch.page)) {
        return false;
      }

      return this.dbObjectPageService.trySwitchPage(tabInfo.tab, page || tabToSwitch.page!, state || tabToSwitch.state);
    };

    const isPageActive = (page: ObjectPage) => page === getPage();

    return {
      get isSupported() {
        return isSupported();
      },
      get tab() {
        return isCurrent() ? tabInfo.tab : null;
      },
      get page() {
        return getPage();
      },
      tabInfo,
      nodeInfo,

      initTab,
      isPageActive,
      trySwitchPage,
      canSwitchPage,
      switchPage,
    };
  };

  private closeConnectionTabs(key: ResourceKeySimple<IConnectionInfoParams>) {
    const tabs = Array.from(
      this.navigationTabsService.findTabs(
        isObjectViewerTab(
          tab => tab.handlerState.connectionKey !== undefined && this.connectionInfoResource.isIntersect(key, tab.handlerState.connectionKey),
        ),
      ),
    ).map(tab => tab.id);

    this.navigationTabsService.closeTabSilent(resourceKeyList(tabs), true);
  }

  private updateConnectionTabs(key: ResourceKeySimple<IConnectionInfoParams>) {
    ResourceKeyUtils.forEach(key, key => {
      const tab = this.navigationTabsService.findTab(
        isObjectViewerTab(
          tab =>
            tab.id === this.navigationTabsService.currentTabId &&
            tab.handlerState.connectionKey !== undefined &&
            this.connectionInfoResource.isKeyEqual(tab.handlerState.connectionKey, key),
        ),
      );

      if (tab) {
        this.navigationTabsService.selectTab(tab.id);
      }
    });
  }

  // this method must be synchronous with nav-tree update
  private removeTabs(key: ResourceKey<string>) {
    const tabs: string[] = [];

    ResourceKeyUtils.forEach(key, key => {
      const tab = this.navigationTabsService.findTab(isObjectViewerTab(tab => tab.handlerState.objectId === key));

      if (tab) {
        if (tab.handlerState.connectionKey) {
          const connection = this.connectionInfoResource.get(tab.handlerState.connectionKey);

          if (connection && !connection.connected) {
            return;
          }
        }

        tabs.push(tab.id);
      }
    });

    this.navigationTabsService.closeTabSilent(resourceKeyList(tabs), true);
  }

  private getProject({ handlerState }: ITab<IObjectViewerTabState>) {
    return handlerState.projectId;
  }

  private getNavNode({ handlerState }: ITab<IObjectViewerTabState>) {
    if (handlerState.connectionKey) {
      if (!this.connectionInfoResource.isConnected(handlerState.connectionKey)) {
        return;
      }
    }

    return {
      nodeId: handlerState.objectId,
      path: handlerState.parents,
    };
  }

  private getConnection(context: ITab<IObjectViewerTabState>) {
    return context.handlerState.connectionKey;
  }

  private getDBObjectCatalog(context: ITab<IObjectViewerTabState>) {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(context.handlerState.objectId);

    if (!nodeInfo.catalogId) {
      return;
    }

    return nodeInfo.catalogId;
  }

  private getDBObjectSchema(context: ITab<IObjectViewerTabState>) {
    const nodeInfo = this.navNodeManagerService.getNodeContainerInfo(context.handlerState.objectId);

    if (!nodeInfo.schemaId) {
      return;
    }

    return nodeInfo.schemaId;
  }

  private getExecutionContext(context: ITab<IObjectViewerTabState>) {
    const connectionKey = context.handlerState.connectionKey;

    if (!connectionKey) {
      return;
    }

    return this.connectionExecutionContexts.values.find(connection => isConnectionInfoParamEqual(connection, connectionKey));
  }

  private selectObjectTab(tab: ITab<IObjectViewerTabState>) {
    if (!this.isCurrent() || tab.handlerState.error) {
      return;
    }

    try {
      const currentPage = this.dbObjectPageService.getPage(tab.handlerState.pageId);

      if (currentPage) {
        this.dbObjectPageService.selectPage(tab, currentPage);
      }

      if (tab.handlerState.childrenError) {
        return;
      }
    } catch (exception: any) {
      this.navigationTabsService.mutateTab(tab, current => {
        current.handlerState.error = true;
      });

      this.notificationService.logException(exception, 'Object Viewer Error', 'Error in Object Viewer while tab selecting');
    }
  }

  private async restoreObjectTab(tab: ITab<IObjectViewerTabState>) {
    if (!this.isCurrentTab(tab)) {
      return false;
    }

    if (
      typeof tab.handlerState.folderId === 'string' &&
      ['string', 'undefined'].includes(typeof tab.handlerState.parentId) &&
      ['object', 'undefined'].includes(typeof tab.handlerState.connectionKey) &&
      ['string', 'undefined'].includes(typeof tab.handlerState.projectId) &&
      Array.isArray(tab.handlerState.parents) &&
      typeof tab.handlerState.objectId === 'string' &&
      typeof tab.handlerState.pagesState === 'object' &&
      typeof tab.handlerState.error === 'boolean' &&
      typeof tab.handlerState.childrenError === 'boolean' &&
      (!tab.handlerState.tabIcon || typeof tab.handlerState.tabIcon === 'string') &&
      (!tab.handlerState.tabTitle || typeof tab.handlerState.tabTitle === 'string')
    ) {
      if (tab.handlerState.connectionKey) {
        await this.connectionInfoResource.load(ConnectionInfoActiveProjectKey);

        if (!this.isCurrentTab(tab)) {
          return false;
        }

        if (!this.connectionInfoResource.has(tab.handlerState.connectionKey)) {
          return false;
        }
      }

      if (!tab.handlerState.objectId.startsWith(NODE_PATH_PREFIX)) {
        return false;
      }

      if (
        !this.navigationTabsService.mutateTab(tab, current => {
          current.handlerState.error = false;
          current.handlerState.childrenError = false;
        })
      ) {
        return false;
      }

      return this.dbObjectPageService.restorePages(tab, () => this.isCurrentTab(tab));
    }

    return false;
  }

  private async canCloseObjectTab(tab: ITab<IObjectViewerTabState>): Promise<boolean> {
    return this.isCurrentTab(tab) && (await this.dbObjectPageService.canClosePages(tab, () => this.isCurrentTab(tab)));
  }

  private async closeObjectTab(tab: ITab<IObjectViewerTabState>) {
    if (this.isCurrentTab(tab)) {
      await this.dbObjectPageService.closePages(tab);
    }
  }

  private canOpenHandler(data: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>) {
    contexts.getContext(this.objectViewerTabContext); // mark can open
  }

  private async navigationHandler(data: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>) {
    try {
      const { nodeInfo, initTab } = contexts.getContext(this.objectViewerTabContext);

      const tab = await initTab();

      if (tab && this.isCurrentTab(tab)) {
        this.navigationTabsService.mutateTab(tab, current => {
          if (
            !current.handlerState.folderId ||
            (data.folderId && current.handlerState.folderId !== data.folderId) ||
            current.handlerState.folderId !== nodeInfo.folderId
          ) {
            current.handlerState.childrenError = false;
            current.handlerState.folderId = data.folderId || nodeInfo.folderId;
          }

          this.navigationTabsService.selectTab(current.id);
        });
      }
    } catch (exception: any) {
      if (this.isCurrent()) {
        this.notificationService.logException(exception, 'Object Viewer Error', 'Error in Object Viewer while processing action with database node');
      }
    }
  }

  private navigationPostHandler(data: INodeNavigationData, contexts: IExecutionContextProvider<INodeNavigationData>) {
    if (!contexts.hasContext(this.objectViewerTabContext)) {
      return;
    }

    try {
      const { switchPage } = contexts.getContext(this.objectViewerTabContext);

      switchPage();
    } catch (exception: any) {
      this.notificationService.logException(exception, 'Object Viewer Error', 'Error in Object Viewer while processing action with database node');
    }
  }
}

export function isObjectViewerTab(tab: ITab): tab is ITab<IObjectViewerTabState>;
export function isObjectViewerTab(predicate: (tab: ITab<IObjectViewerTabState>) => boolean): (tab: ITab) => tab is ITab<IObjectViewerTabState>;

export function isObjectViewerTab(
  tab: ITab | ((tab: ITab<IObjectViewerTabState>) => boolean),
): boolean | ((tab: ITab) => tab is ITab<IObjectViewerTabState>) {
  if (typeof tab === 'function') {
    const predicate = tab;
    return (tab: ITab): tab is ITab<IObjectViewerTabState> => {
      const objectViewerTab = tab.handlerId === objectViewerTabHandlerKey;

      if (!predicate || !objectViewerTab) {
        return objectViewerTab;
      }

      return predicate(tab);
    };
  }

  return tab.handlerId === objectViewerTabHandlerKey;
}
