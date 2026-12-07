/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { action, computed, makeObservable, observable, runInAction } from 'mobx';

import {
  type Connection,
  ConnectionInfoResource,
  ConnectionsManagerService,
  DriverCatalogBootstrap,
  type ExecutionContextSubscription,
  type IConnectionInfoParams,
  type IConnectionProvider,
  type IConnectionRequiredProvider,
  type IConnectionSetter,
  type IExecutionContextProvider,
  type IObjectCatalogProvider,
  type IObjectCatalogSetter,
  type IObjectLoaderProvider,
  type IObjectSchemaProvider,
  type IObjectSchemaSetter,
  isConnectionProvider,
  isConnectionRequiredProvider,
  isConnectionSetter,
  isExecutionContextProvider,
  isObjectCatalogProvider,
  isObjectCatalogSetter,
  isObjectLoaderProvider,
  isObjectSchemaProvider,
  isObjectSchemaSetter,
  type IStructContainers,
  type ObjectContainer,
  serializeConnectionParam,
} from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { ExtensionUtils, type IExtension } from '@cloudbeaver/core-extensions';
import { type IDataContextActiveNode, type IObjectNavNodeProvider, isObjectNavNodeProvider } from '@cloudbeaver/core-navigation-tree';
import {
  type IProjectProvider,
  type IProjectSetter,
  type IProjectSetterState,
  isProjectProvider,
  isProjectSetter,
  isProjectSetterState,
} from '@cloudbeaver/core-projects';
import type { ILoadableState } from '@cloudbeaver/core-utils';
import { type ITab, NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

import { observeActiveConnection } from './observeActiveConnection.js';
import { observeActiveExecutionContext } from './observeActiveExecutionContext.js';
import { observeCurrentConnection } from './observeCurrentConnection.js';

export interface IConnectionInfo {
  name?: string;
  driverIcon?: string;
}

interface IActiveItem<T> {
  id: string;
  context: T;
  getCurrentNavNode?: IObjectNavNodeProvider<T>;
  getProjectSetterState?: IProjectSetterState<T>;
  getCurrentProjectId?: IProjectProvider<T>;
  getCurrentConnectionId?: IConnectionProvider<T>;
  getCurrentSchemaId?: IObjectSchemaProvider<T>;
  getCurrentCatalogId?: IObjectCatalogProvider<T>;
  getCurrentExecutionContext?: IExecutionContextProvider<T>;
  getCurrentLoader?: IObjectLoaderProvider<T>;
  getCurrentConnectionRequired?: IConnectionRequiredProvider<T>;
  changeConnectionId?: IConnectionSetter<T>;
  changeProjectId?: IProjectSetter<T>;
  changeCatalogId?: IObjectCatalogSetter<T>;
  changeSchemaId?: IObjectSchemaSetter<T>;
}

@injectable(() => [NavigationTabsService, ConnectionInfoResource, ConnectionsManagerService, DriverCatalogBootstrap, NotificationService])
export class ConnectionSchemaManagerService {
  get activeNavNode(): IDataContextActiveNode | null | undefined {
    if (!this.activeItem?.getCurrentNavNode) {
      return null;
    }

    return this.activeItem.getCurrentNavNode(this.activeItem.context);
  }

  get activeProjectId(): string | null | undefined {
    if (!this.activeItem?.getCurrentProjectId) {
      return null;
    }

    return this.activeItem.getCurrentProjectId(this.activeItem.context);
  }

  get activeConnectionKey(): IConnectionInfoParams | null | undefined {
    if (!this.activeItem?.getCurrentConnectionId) {
      return null;
    }

    return this.activeItem.getCurrentConnectionId(this.activeItem.context);
  }

  get currentProjectId(): string | null | undefined {
    if (this.pendingProjectId !== null) {
      return this.pendingProjectId;
    }

    return this.activeProjectId;
  }

  get currentConnectionKey(): IConnectionInfoParams | null | undefined {
    if (this.pendingConnectionKey !== null) {
      return this.pendingConnectionKey;
    }

    return this.activeConnectionKey;
  }

  get currentConnectionRequired(): boolean | undefined {
    if (!this.activeItem?.getCurrentConnectionRequired) {
      return;
    }

    return this.activeItem.getCurrentConnectionRequired(this.activeItem.context);
  }

  get activeObjectCatalogId(): string | undefined {
    if (!this.activeItem?.getCurrentCatalogId) {
      return;
    }

    return this.activeItem.getCurrentCatalogId(this.activeItem.context);
  }

  get currentObjectCatalogId(): string | undefined {
    if (this.pendingCatalogId !== null) {
      return this.pendingCatalogId;
    }

    return this.activeObjectCatalogId;
  }

  get activeExecutionContext() {
    if (!this.activeItem?.getCurrentExecutionContext) {
      return;
    }

    return this.activeItem.getCurrentExecutionContext(this.activeItem.context);
  }

  get currentObjectLoaders(): ILoadableState[] {
    const item = this.activeItem;

    if (!item?.getCurrentLoader) {
      return [];
    }

    let loaders = this.loaders.get(item);

    if (!loaders) {
      loaders = computed(() => item.getCurrentLoader!(item.context));
      this.loaders.set(item, loaders);
    }

    return loaders.get();
  }

  get currentObjectSchemaId(): string | undefined {
    if (this.pendingSchemaId !== null) {
      return this.pendingSchemaId;
    }

    if (!this.activeItem?.getCurrentSchemaId) {
      return;
    }

    return this.activeItem.getCurrentSchemaId(this.activeItem.context);
  }

  get currentConnection(): Connection | undefined {
    if (!this.currentConnectionKey) {
      return;
    }

    return this.connectionInfoResource.get(this.currentConnectionKey);
  }

  get currentObjectCatalog(): ObjectContainer | undefined {
    if (!this.currentConnectionKey || !this.currentObjectCatalogId) {
      return;
    }

    return this.connectionsManagerService.getObjectContainerById(this.currentConnectionKey, this.currentObjectCatalogId);
  }

  get currentObjectSchema(): ObjectContainer | undefined {
    if (!this.currentConnectionKey || !this.currentObjectSchemaId) {
      return;
    }

    return this.connectionsManagerService.getObjectContainerById(this.currentConnectionKey, this.currentObjectCatalogId, this.currentObjectSchemaId);
  }

  get objectContainerList(): IStructContainers | undefined {
    if (!this.currentConnectionKey) {
      return;
    }

    return this.connectionsManagerService.connectionContainers.get({
      ...this.currentConnectionKey,
      catalogId: this.currentObjectCatalogId,
    });
  }

  get isProjectChangeable(): boolean {
    return !!this.activeItem?.changeProjectId && !!this.activeItem.getProjectSetterState?.(this.activeItem.context);
  }

  get isConnectionChangeable(): boolean {
    return !!this.activeItem?.changeConnectionId;
  }

  get isObjectCatalogChangeable(): boolean {
    return !!this.activeItem?.changeCatalogId && !!this.objectContainerList?.supportsCatalogChange;
  }

  get isObjectSchemaChangeable(): boolean {
    return !!this.activeItem?.changeSchemaId && !!this.objectContainerList?.supportsSchemaChange;
  }

  get isChangingProject(): boolean {
    return this.changingProjectId;
  }

  get isChangingConnection(): boolean {
    return this.changingConnection;
  }

  get isChangingConnectionContainer(): boolean {
    return this.changingConnectionContainer;
  }

  get activeItem(): IActiveItem<any> | null {
    const active = this.activeTabObservation.getSnapshot();

    if (!active) {
      return null;
    }

    const cached = this.items.get(active);

    if (cached) {
      return cached;
    }

    const { tab, handler } = active;
    const item: IActiveItem<ITab> = {
      id: tab.id,
      context: tab,
    };

    if (handler?.extensions) {
      this.setExtensions(item, handler.extensions);
    }

    this.items.set(active, item);

    return item;
  }

  readonly activeTabObservation: {
    getSnapshot: NavigationTabsService['getActiveTabHandlerSnapshot'];
    subscribe: NavigationTabsService['subscribeActiveTabHandler'];
  };
  readonly activeConnectionObservation: ReturnType<typeof observeActiveConnection>;
  readonly subscribeActiveExecutionContext: ExecutionContextSubscription;
  readonly subscribeCurrentConnection: ExecutionContextSubscription;

  private readonly items = new WeakMap<object, IActiveItem<ITab>>();
  private readonly pendingConnectionListeners = new Set<() => void>();
  private readonly loaders = new WeakMap<IActiveItem<ITab>, ReturnType<typeof computed<ILoadableState[]>>>();
  private pendingProjectId: string | null;
  private pendingConnectionKey: IConnectionInfoParams | null;
  private pendingCatalogId: string | null | undefined;
  private pendingSchemaId: string | null | undefined;
  private changingProjectId: boolean;
  private changingConnection: boolean;
  private changingConnectionContainer: boolean;

  constructor(
    navigationTabsService: NavigationTabsService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly connectionsManagerService: ConnectionsManagerService,
    private readonly driverCatalogBootstrap: DriverCatalogBootstrap,
    private readonly notificationService: NotificationService,
  ) {
    this.activeTabObservation = {
      getSnapshot: navigationTabsService.getActiveTabHandlerSnapshot,
      subscribe: navigationTabsService.subscribeActiveTabHandler,
    };

    this.activeConnectionObservation = observeActiveConnection(navigationTabsService, () => this.activeItem?.getCurrentConnectionId);
    this.subscribeActiveExecutionContext = observeActiveExecutionContext(navigationTabsService, () => this.activeItem?.getCurrentExecutionContext);
    this.subscribeCurrentConnection = observeCurrentConnection(
      () => this.currentConnectionKey,
      this.connectionInfoResource,
      this.activeConnectionObservation.subscribe,
      this.subscribeActiveExecutionContext,
      listener => {
        this.pendingConnectionListeners.add(listener);
        return () => this.pendingConnectionListeners.delete(listener);
      },
    );

    this.changingProjectId = false;
    this.changingConnection = false;
    this.changingConnectionContainer = false;
    this.pendingConnectionKey = null;
    this.pendingProjectId = null;
    this.pendingCatalogId = null;
    this.pendingSchemaId = null;

    makeObservable<
      ConnectionSchemaManagerService,
      | 'changingProjectId'
      | 'changingConnection'
      | 'changingConnectionContainer'
      | 'pendingProjectId'
      | 'pendingConnectionKey'
      | 'pendingCatalogId'
      | 'pendingSchemaId'
      | 'setExtensions'
    >(this, {
      changingProjectId: observable,
      changingConnection: observable,
      changingConnectionContainer: observable,
      pendingProjectId: observable,
      pendingConnectionKey: observable,
      pendingCatalogId: observable,
      pendingSchemaId: observable,
      setExtensions: action,
    });
  }

  async selectProjectId(projectId: string): Promise<void> {
    if (!this.activeItem?.changeProjectId) {
      return;
    }

    try {
      runInAction(() => {
        this.changingProjectId = true;
        this.pendingProjectId = projectId;
      });

      await this.activeItem.changeProjectId(projectId, this.activeItem.context);
    } finally {
      runInAction(() => {
        this.changingProjectId = false;
        this.pendingProjectId = null;
      });
    }
  }

  /**
   * Trigger when user select connection in dropdown
   */
  async selectConnection(connectionKey: IConnectionInfoParams | null): Promise<void> {
    if (!this.activeItem?.changeConnectionId) {
      return;
    }

    try {
      runInAction(() => {
        this.changingProjectId = true;
        this.changingConnection = true;

        this.pendingProjectId = connectionKey ? connectionKey.projectId : null;
        this.pendingConnectionKey = connectionKey;

        this.pendingSchemaId = undefined;
        this.pendingCatalogId = undefined;
      });

      this.notifyPendingConnection();
      await this.activeItem.changeConnectionId(connectionKey, this.activeItem.context);
      await this.updateContainer(connectionKey);
    } finally {
      runInAction(() => {
        this.changingProjectId = false;
        this.changingConnection = false;
        this.pendingProjectId = null;
        this.pendingConnectionKey = null;
        this.pendingSchemaId = null;
        this.pendingCatalogId = null;
      });

      this.notifyPendingConnection();
    }
  }

  private notifyPendingConnection(): void {
    for (const listener of [...this.pendingConnectionListeners]) {
      try {
        listener();
      } catch (error) {
        console.error(error);
      }
    }
  }

  async onConnectionUpdate(): Promise<void> {
    await this.updateContainer(this.currentConnectionKey);
  }

  /**
   * Trigger when user select catalog in dropdown
   */
  async selectCatalog(catalogId: string, resetSchemaId = true): Promise<void> {
    if (!this.activeItem?.changeCatalogId) {
      throw new Error('The try to change catalog without connection');
    }

    try {
      runInAction(() => {
        this.changingConnectionContainer = true;
        this.pendingCatalogId = catalogId;

        if (resetSchemaId) {
          this.pendingSchemaId = undefined;
        }
      });

      await this.activeItem.changeCatalogId(catalogId, this.activeItem.context);
      await this.updateContainer(this.currentConnectionKey, catalogId);
    } finally {
      runInAction(() => {
        if (resetSchemaId) {
          this.pendingSchemaId = null;
        }

        this.pendingCatalogId = null;
        this.changingConnectionContainer = false;
      });
    }
  }

  /**
   * Trigger when user select schema in dropdown
   */
  async selectSchema(schemaId: string, catalogId?: string): Promise<void> {
    if (!this.activeItem?.changeSchemaId) {
      throw new Error('The try to change schema without connection');
    }

    try {
      runInAction(() => {
        this.changingConnectionContainer = true;
        this.pendingSchemaId = schemaId;
      });

      if (catalogId) {
        await this.selectCatalog(catalogId, false);
      }

      await this.activeItem.changeSchemaId(schemaId, this.activeItem.context);
    } finally {
      runInAction(() => {
        this.pendingSchemaId = null;
        this.changingConnectionContainer = false;
      });
    }
  }

  async updateContainer(key?: IConnectionInfoParams | null, catalogId?: string): Promise<void> {
    if (!key) {
      key = this.currentConnectionKey;
    }

    if (!catalogId) {
      catalogId = this.currentObjectCatalogId;
    }

    if (!key) {
      return;
    }

    const connection = this.connectionInfoResource.get(key);

    if (!connection) {
      console.warn(`Connection Schema Manager: connection (${serializeConnectionParam(key)}) not exists`);
      return;
    }

    try {
      await this.driverCatalogBootstrap.captureRead().run();
    } catch (exception: any) {
      this.notificationService.logException(exception, "Can't load database drivers", '', true);
    }

    if (!connection.connected) {
      return;
    }

    try {
      await this.connectionsManagerService.loadObjectContainer(key, catalogId);
    } catch (exception: any) {
      this.notificationService.logException(exception, `Can't load objectContainers for ${serializeConnectionParam(key)}@${catalogId}`, '', true);
    }
  }

  private setExtensions<T>(item: IActiveItem<T>, extensions: Array<IExtension<T>>) {
    ExtensionUtils.from(extensions)
      .on(isObjectNavNodeProvider, extension => {
        item.getCurrentNavNode = extension;
      })
      .on(isProjectSetterState, extension => {
        item.getProjectSetterState = extension;
      })
      .on(isProjectProvider, extension => {
        item.getCurrentProjectId = extension;
      })
      .on(isConnectionProvider, extension => {
        item.getCurrentConnectionId = extension;
      })
      .on(isObjectCatalogProvider, extension => {
        item.getCurrentCatalogId = extension;
      })
      .on(isObjectSchemaProvider, extension => {
        item.getCurrentSchemaId = extension;
      })
      .on(isExecutionContextProvider, extension => {
        item.getCurrentExecutionContext = extension;
      })
      .on(isObjectLoaderProvider, extension => {
        item.getCurrentLoader = extension;
      })
      .on(isConnectionRequiredProvider, extension => {
        item.getCurrentConnectionRequired = extension;
      })

      .on(isProjectSetter, extension => {
        item.changeProjectId = extension;
      })
      .on(isConnectionSetter, extension => {
        item.changeConnectionId = extension;
      })
      .on(isObjectCatalogSetter, extension => {
        item.changeCatalogId = extension;
      })
      .on(isObjectSchemaSetter, extension => {
        item.changeSchemaId = extension;
      });
  }
}
