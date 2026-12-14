/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action, comparer, computed, makeObservable, observable, reaction, type IReactionDisposer } from 'mobx';

import { UserConfigurationStorage, UserDataService } from '@cloudbeaver/core-authentication';
import {
  ConnectionInfoActiveProjectKey,
  ConnectionInfoResource,
  createConnectionParam,
  type IConnectionInfoParams,
  isConnectionInfoParamEqual,
} from '@cloudbeaver/core-connections';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { ConnectionSchemaManagerService } from '@cloudbeaver/plugin-datasource-context-switch';
import { NavigationTabsService } from '@cloudbeaver/plugin-navigation-tabs';

export interface IAIChatContextInfo {
  connectionKey: IConnectionInfoParams;
  catalog?: string;
  schema?: string;
}

interface ISettings {
  context?: IAIChatContextInfo | null;
}

@injectable(() => [ConnectionSchemaManagerService, NavigationTabsService, ConnectionInfoResource, UserDataService, UserConfigurationStorage])
export class AIChatContextService extends Bootstrap {
  readonly onContextChange = new SyncExecutor<IAIChatContextInfo | null>();

  get currentContext(): IAIChatContextInfo | null {
    if (this.context && this.connectionInfoResource.isIntersect(ConnectionInfoActiveProjectKey, this.context.connectionKey)) {
      return this.context;
    }

    return null;
  }

  private get settings(): ISettings {
    return this.userDataService.withStorage(this.userConfigurationStorage).getUserData<ISettings>('ai-chat-context', () => ({}));
  }

  private context: IAIChatContextInfo | null = null;
  private overriddenConnection: IConnectionInfoParams | null = null;
  private contextDisposer?: IReactionDisposer;
  private tabDisposer?: IReactionDisposer;

  constructor(
    private readonly connectionSchemaManagerService: ConnectionSchemaManagerService,
    private readonly navigationTabsService: NavigationTabsService,
    private readonly connectionInfoResource: ConnectionInfoResource,
    private readonly userDataService: UserDataService,
    private readonly userConfigurationStorage: UserConfigurationStorage,
  ) {
    super();

    makeObservable<this, 'context' | 'handleTabsInit'>(this, {
      context: observable.ref,
      currentContext: computed.struct,
      setContext: action,
      handleTabsInit: action.bound,
    });
  }

  setContext(context: IAIChatContextInfo | null): void {
    this.overriddenConnection = this.getContext()?.connectionKey ?? null;
    this.context = context;
    this.settings.context = context;
  }

  getContext(): IAIChatContextInfo | null {
    const context = this.connectionSchemaManagerService.activeExecutionContext;

    if (context) {
      return {
        connectionKey: createConnectionParam(context.projectId, context.connectionId),
        catalog: context.defaultCatalog,
        schema: context.defaultSchema,
      };
    }

    const connectionKey = this.connectionSchemaManagerService.activeConnectionKey;

    return connectionKey ? { connectionKey } : null;
  }

  override register(): void {
    this.navigationTabsService.onInit.addHandler(this.handleTabsInit);
    this.contextDisposer = reaction(
      () => this.currentContext,
      context => this.onContextChange.execute(context),
    );
  }

  private handleTabsInit(initialized: boolean): void {
    this.tabDisposer?.();
    this.overriddenConnection = null;
    this.context = null;

    if (!initialized) {
      return;
    }

    this.tabDisposer = reaction(
      () => {
        const context = this.getContext();

        return { context, fallback: context ? null : (this.settings.context ?? null) };
      },
      ({ context, fallback }) => {
        // A closing tab can lose its datasource before the next tab becomes active.
        if (!context) {
          this.context = fallback;
          return;
        }

        if (this.overriddenConnection && isConnectionInfoParamEqual(context.connectionKey, this.overriddenConnection)) {
          return;
        }

        this.overriddenConnection = null;
        this.context = context;
      },
      { equals: comparer.structural, fireImmediately: true },
    );
  }

  override dispose(): void {
    this.navigationTabsService.onInit.removeHandler(this.handleTabsInit);
    this.tabDisposer?.();
    this.contextDisposer?.();
  }
}
