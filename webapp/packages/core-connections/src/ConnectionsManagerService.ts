/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable } from 'mobx';

import { ProcessSnackbar } from '@cloudbeaver/core-blocks';
import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { Executor, ExecutorInterrupter, type IExecutor } from '@cloudbeaver/core-executor';
import { type ProjectInfo, projectInfoSortByName, ProjectsService } from '@cloudbeaver/core-projects';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import type { IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import {
  type Connection,
  ConnectionInfoActiveProjectKey,
  ConnectionInfoResource,
  createConnectionParam,
  isConnectionInfoParamEqual,
} from './ConnectionInfoResource.js';
import type { IStructContainers, ObjectContainer } from './ConnectionContainer.js';
import { ConnectionContainers } from './Effect/compatibility/ConnectionContainers.js';

export interface IRequireConnectionExecutorData {
  key: IConnectionInfoParams;
  resetCredentials?: boolean;
}

export interface IConnectionExecutorData {
  connections: IConnectionInfoParams[];
  state: 'before' | 'after';
}

@injectable(() => [ConnectionInfoResource, ConnectionContainers, NotificationService, ProjectsService, EffectCompatibilityBootstrap])
export class ConnectionsManagerService {
  get projectConnections(): Connection[] {
    return this.connectionInfoResource.get(ConnectionInfoActiveProjectKey).filter(connection => connection !== undefined);
  }
  get createConnectionProjects(): ProjectInfo[] {
    return this.projectsService.activeProjects.filter(project => project.canEditDataSources).sort(projectInfoSortByName);
  }
  readonly connectionExecutor: IExecutor<IRequireConnectionExecutorData>;
  readonly onDisconnect: IExecutor<IConnectionExecutorData>;
  readonly onDelete: IExecutor<IConnectionExecutorData>;

  private disconnecting: boolean;

  constructor(
    readonly connectionInfoResource: ConnectionInfoResource,
    readonly connectionContainers: ConnectionContainers,
    private readonly notificationService: NotificationService,
    private readonly projectsService: ProjectsService,
    private readonly effects: EffectCompatibilityBootstrap,
  ) {
    this.disconnecting = false;

    this.connectionExecutor = new Executor<IRequireConnectionExecutorData>(null, (a, b) => isConnectionInfoParamEqual(a.key, b.key));
    this.onDisconnect = new Executor();
    this.onDelete = new Executor();

    this.connectionExecutor.addHandler(data => connectionInfoResource.load(data.key));
    this.onDelete.before(this.onDisconnect);
    this.connectionInfoResource.onConnectionClose.next(this.onDisconnect, key => ({
      connections: [key],
      state: 'after' as const,
    }));

    makeObservable(this, {
      projectConnections: computed<Connection[]>({
        equals: isArraysEqual,
      }),
      createConnectionProjects: computed<ProjectInfo[]>({
        equals: isArraysEqual,
      }),
    });
  }

  async requireConnection(key: IConnectionInfoParams, resetCredentials?: boolean): Promise<Connection | null> {
    const context = await this.connectionExecutor.execute({ key, resetCredentials });
    const connection = context.getContext(this.connectionContext);

    return connection.connection;
  }

  getObjectContainerById(connectionKey: IConnectionInfoParams, objectCatalogId?: string, objectSchemaId?: string): ObjectContainer | undefined {
    if (objectCatalogId) {
      const objectContainers = this.connectionContainers.getCatalogData(connectionKey, objectCatalogId);

      if (!objectContainers) {
        return;
      }

      if (!objectSchemaId) {
        return objectContainers.catalog;
      }

      return objectContainers.schemaList.find(objectContainer => objectContainer.name === objectSchemaId);
    }

    if (objectSchemaId) {
      return this.connectionContainers.getSchema(connectionKey, objectSchemaId);
    }

    return undefined;
  }

  async deleteConnection({ projectId, connectionId }: IConnectionInfoParams): Promise<boolean> {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      return false;
    }

    const key = { projectId, connectionId };
    const connection = await this.connectionInfoResource.load(key);

    if (!session.active || !connection?.canDelete) {
      return false;
    }

    const contexts = await this.onDelete.execute({
      connections: [key],
      state: 'before',
    });

    if (!session.active || ExecutorInterrupter.isInterrupted(contexts) || !this.connectionInfoResource.get(key)?.canDelete) {
      return false;
    }

    await this.connectionInfoResource.deleteConnection(key);

    if (!session.active) {
      return false;
    }

    this.onDelete.execute({
      connections: [key],
      state: 'after',
    });

    return true;
  }

  hasAnyConnection(connected?: boolean): boolean {
    if (connected) {
      return this.projectConnections.some(connection => connection.connected);
    }

    return !!this.projectConnections.length;
  }

  connectionContext() {
    return {
      connection: null as Connection | null,
    };
  }

  private async _closeConnectionAsync(key: IConnectionInfoParams) {
    if (!this.connectionInfoResource.get(key)?.connected) {
      return;
    }

    await this.connectionInfoResource.close(key);
  }

  async closeAllConnections(): Promise<void> {
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || this.disconnecting) {
      return;
    }

    const connectionParams = this.projectConnections.map(connection => createConnectionParam(connection));
    const contexts = await this.onDisconnect.execute({
      connections: connectionParams,
      state: 'before',
    });

    if (!session.active || this.disconnecting || ExecutorInterrupter.isInterrupted(contexts)) {
      return;
    }

    this.disconnecting = true;
    const { controller, notification } = this.notificationService.processNotification(() => ProcessSnackbar, {}, { title: 'Disconnecting...' });

    try {
      for (const key of connectionParams) {
        if (!session.active) {
          break;
        }

        await this._closeConnectionAsync(key);
      }

      notification.close();
    } catch (e: any) {
      controller.reject(e);
    } finally {
      this.disconnecting = false;
    }
  }

  async closeConnectionAsync({ projectId, connectionId }: IConnectionInfoParams): Promise<void> {
    const session = this.effects.applicationIfInitialized?.current;
    const key = { projectId, connectionId };
    const connection = this.connectionInfoResource.get(key);

    if (!session?.active || !connection?.connected) {
      return;
    }

    const contexts = await this.onDisconnect.execute({
      connections: [key],
      state: 'before',
    });

    if (!session.active || ExecutorInterrupter.isInterrupted(contexts) || !this.connectionInfoResource.get(key)?.connected) {
      return;
    }

    const { controller, notification } = this.notificationService.processNotification(() => ProcessSnackbar, {}, { title: 'Disconnecting...' });

    try {
      await this._closeConnectionAsync(key);

      notification.close();
    } catch (exception: any) {
      controller.reject(exception);
    }
  }

  loadObjectContainer(key: IConnectionInfoParams, catalogId?: string): Promise<IStructContainers | undefined> {
    return this.connectionContainers.load({ projectId: key.projectId, connectionId: key.connectionId, catalogId });
  }
}
