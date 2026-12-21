/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type Context, Effect } from 'effect';
import { computed, makeObservable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import type { IExecutor } from '@cloudbeaver/core-executor';
import { type ProjectInfo, projectInfoSortByName, ProjectsService } from '@cloudbeaver/core-projects';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { isArraysEqual } from '@cloudbeaver/core-utils';

import type { IConnectionInfoParams } from './CONNECTION_INFO_PARAM_SCHEMA.js';
import { bindConnectionLifecycleInputs, listProjectConnections } from './bindConnectionLifecycleInputs.js';
import { selectConnectionCreationProjects } from './ConnectionCreationProjects.js';
import { type Connection, ConnectionInfoResource } from './ConnectionInfoResource.js';
import type { IStructContainers, ObjectContainer } from './ConnectionContainer.js';
import { ConnectionLifecycleEvents } from './ConnectionLifecycleEvents.js';
import { ConnectionRequirementExecutor, captureConnectionRequirement } from './ConnectionRequirementExecutor.js';
import type { captureConnectionAdmission } from './Effect/state/connectionInventory.js';
import { ConnectionContainers } from './Effect/compatibility/ConnectionContainers.js';

export interface IRequireConnectionExecutorData {
  key: IConnectionInfoParams;
  resetCredentials?: boolean;
  readonly admission?: ReturnType<typeof captureConnectionAdmission>;
}

export interface IConnectionExecutorData {
  connections: IConnectionInfoParams[];
  state: 'before' | 'after';
}

@injectable(() => [ConnectionInfoResource, ConnectionContainers, NotificationService, ProjectsService, EffectCompatibilityBootstrap])
export class ConnectionsManagerService {
  get projectConnections(): Connection[] {
    return listProjectConnections(this.connectionInfoResource);
  }
  get createConnectionProjects(): ProjectInfo[] {
    return selectConnectionCreationProjects(this.projectsService.activeProjects, projectInfoSortByName);
  }
  readonly connectionExecutor: IExecutor<IRequireConnectionExecutorData>;
  readonly onDisconnect: IExecutor<IConnectionExecutorData>;
  readonly onDelete: IExecutor<IConnectionExecutorData>;

  private readonly lifecycle: Context.Service.Shape<typeof ConnectionLifecycleEvents>;

  constructor(
    readonly connectionInfoResource: ConnectionInfoResource,
    readonly connectionContainers: ConnectionContainers,
    notificationService: NotificationService,
    private readonly projectsService: ProjectsService,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionRequirements?: Context.Service.Shape<typeof ConnectionRequirementExecutor>,
    lifecycleEvents?: Context.Service.Shape<typeof ConnectionLifecycleEvents>,
  ) {
    this.connectionExecutor =
      connectionRequirements?.executor ?? ConnectionRequirementExecutor.unscoped(() => effects.applicationIfInitialized?.current);

    this.lifecycle =
      lifecycleEvents ?? ConnectionLifecycleEvents.unscoped(bindConnectionLifecycleInputs(connectionInfoResource, notificationService, effects));

    this.onDisconnect = this.lifecycle.onDisconnect;
    this.onDelete = this.lifecycle.onDelete;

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
    const session = this.effects.applicationIfInitialized?.current;

    if (!session?.active || this.connectionRequirements?.isActive() === false) {
      return null;
    }

    const data = captureConnectionRequirement(session, { key, resetCredentials });
    const context = await this.connectionExecutor.execute(data);

    if (this.connectionRequirements?.isActive() === false || !data.admission?.current()) {
      return null;
    }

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

  deleteConnection(key: IConnectionInfoParams): Promise<boolean> {
    return Effect.runPromise(this.lifecycle.deleteConnection(key));
  }

  hasAnyConnection(connected?: boolean): boolean {
    if (connected) {
      return this.projectConnections.some(connection => connection.connected);
    }

    return !!this.projectConnections.length;
  }

  connectionContext(): { connection: Connection | null } {
    return {
      connection: null,
    };
  }

  closeAllConnections(): Promise<void> {
    return Effect.runPromise(this.lifecycle.closeAllConnections());
  }

  closeConnectionAsync(key: IConnectionInfoParams): Promise<void> {
    return Effect.runPromise(this.lifecycle.closeConnection(key));
  }

  loadObjectContainer(key: IConnectionInfoParams, catalogId?: string): Promise<IStructContainers | undefined> {
    return this.connectionContainers.load({ projectId: key.projectId, connectionId: key.connectionId, catalogId });
  }
}
