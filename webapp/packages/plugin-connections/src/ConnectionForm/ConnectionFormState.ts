/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { FormState, type IFormState } from '@cloudbeaver/core-ui';
import {
  captureConnectionLifetime,
  captureConnectionRead,
  connectionNetworkHandlers,
  connectionConfiguration,
  createDatabaseConnection,
  updateDatabaseConnection,
  testDatabaseConnection,
  readProjectConnectionRows,
  type DatabaseConnection,
  readEffectiveDriverProperties,
  type ConnectionNetworkHandler,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { Effect } from 'effect';
import type { ConnectionConfigInput, IObjectPropertyInfo, TestConnectionMutation } from '@cloudbeaver/core-sdk';
import { toJS } from 'mobx';

import type { ConnectionFormService } from './ConnectionFormService.js';
import type { IConnectionFormState } from './IConnectionFormState.js';

export class ConnectionFormState extends FormState<IConnectionFormState> {
  declare readonly service: ConnectionFormService;
  readonly access;
  private readonly lifetime = new AbortController();
  readonly signal = this.lifetime.signal;

  constructor(connectionFormService: ConnectionFormService, config: IConnectionFormState) {
    super(connectionFormService, config);
    const session = connectionFormService.inputs.effects.applicationIfInitialized?.current;

    if (!session?.active) {
      throw new Error('Connection draft requires an active session');
    }

    this.access = captureConnectionLifetime(session);
  }

  get current(): boolean {
    return !this.signal.aborted && this.access.current();
  }

  readDriverDefaults(config: ConnectionConfigInput, signal = this.signal): Promise<IObjectPropertyInfo[]> {
    const { projectId } = this.state;
    const options = connectionConfiguration(toJS(config));
    // Omit draft properties: the backend would echo them instead of the effective values.
    delete options.properties;
    const variables = { projectId, config: options };

    const current = () =>
      this.current && this.state.projectId === projectId && config.driverId === options.driverId && config.authModelId === options.authModelId;

    return Effect.runPromise(readEffectiveDriverProperties(this.access.session, variables, current), {
      signal: AbortSignal.any([signal, this.signal]),
    });
  }

  async connectionNames(projectId: string): Promise<string[]> {
    const rows = await Effect.runPromise(readProjectConnectionRows(this.access.session, projectId), { signal: this.signal });
    return rows.map(connection => connection.name);
  }

  createConnection(projectId: string, config: ConnectionConfigInput): Promise<DatabaseConnection> {
    const current = () => this.current && this.state.projectId === projectId && this.mode === 'create';
    return Effect.runPromise(createDatabaseConnection(this.access.session, projectId, toJS(config), current));
  }

  updateConnection(key: IConnectionInfoParams, config: ConnectionConfigInput): Promise<DatabaseConnection> {
    const current = () => this.current && this.state.projectId === key.projectId && this.mode === 'edit' && config.connectionId === key.connectionId;
    return Effect.runPromise(updateDatabaseConnection(this.access.session, key, connectionConfiguration(toJS(config)), current));
  }

  testConnection(projectId: string, config: ConnectionConfigInput): Promise<TestConnectionMutation['connection']> {
    const current = () => this.current && this.state.projectId === projectId;
    return Effect.runPromise(testDatabaseConnection(this.access.session, projectId, toJS(config), current), { signal: this.signal });
  }

  hasNetworkHandlers(key: IConnectionInfoParams): boolean {
    const { session } = this.access;

    if (!this.current || !captureConnectionRead(session, key)()) {
      return false;
    }

    const result = session.registry.get(connectionNetworkHandlers.entry(session, key).snapshot);

    return result._tag === 'Success' && !result.waiting;
  }

  async readNetworkHandlers(key: IConnectionInfoParams): Promise<readonly ConnectionNetworkHandler[]> {
    const { session } = this.access;

    if (!this.current) {
      throw new Error('Connection draft was retired');
    }

    const handlers = await Effect.runPromise(connectionNetworkHandlers.read(session, key), { signal: this.signal });

    if (!this.hasNetworkHandlers(key)) {
      throw new Error('Connection network configuration was superseded');
    }

    return handlers;
  }

  override async save(...args: Parameters<FormState<IConnectionFormState>['save']>): Promise<boolean> {
    return this.current && (await super.save(...args)) && this.current;
  }

  override dispose(): Promise<void> {
    this.lifetime.abort();
    return super.dispose();
  }
}

export function connectionDraft(form: IFormState<IConnectionFormState>): ConnectionFormState {
  if (!(form instanceof ConnectionFormState)) {
    throw new TypeError('Expected a connection draft');
  }

  return form;
}
