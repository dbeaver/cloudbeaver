/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { makeObservable, observable, reaction } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { ConnectionSchemaManagerService } from '@cloudbeaver/plugin-datasource-context-switch';
import {
  createConnectionParam,
  isConnectionInfoParamEqual,
  type IConnectionExecutionContextInfo,
  type IConnectionInfoParams,
} from '@cloudbeaver/core-connections';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { UserInfoResource } from '@cloudbeaver/core-authentication';
import { SqlDataSourceService } from '@cloudbeaver/plugin-sql-editor';
import { isSQLEditorTab } from '@cloudbeaver/plugin-sql-editor-navigation-tab';

export interface IAIChatContextInfo {
  connectionKey: IConnectionInfoParams;
  catalog?: string;
  schema?: string;
}

const SYNC_CONTEXT_DELAY = 500;

@injectable(() => [ConnectionSchemaManagerService, UserInfoResource, ProjectsService, SqlDataSourceService])
export class AIChatContextService extends Bootstrap {
  onContextChange: SyncExecutor<IAIChatContextInfo | null>;

  get currentContext(): IAIChatContextInfo | null {
    return this.context;
  }

  private context: IAIChatContextInfo | null = null;
  private releaseContextObservation?: () => void;
  private readonly releaseIdentity: () => void;
  private retired = false;

  constructor(
    private readonly connectionSchemaManagerService: ConnectionSchemaManagerService,
    userInfoResource: UserInfoResource,
    projectsService: ProjectsService,
    private readonly sqlDataSourceService: SqlDataSourceService,
  ) {
    super();

    this.onContextChange = new SyncExecutor<IAIChatContextInfo | null>();

    const reset = () => this.setContext(null);
    const projectChanged: Parameters<typeof projectsService.onActiveProjectChange.addHandler>[0] = data => {
      if (data.type === 'after' && this.currentContext) {
        const hasProject = data.projects.includes(this.currentContext.connectionKey.projectId);

        if (!hasProject) {
          this.setContext(null);
        }
      }
    };

    userInfoResource.onUserChange.addHandler(reset);
    projectsService.onActiveProjectChange.addHandler(projectChanged);
    this.releaseIdentity = () => {
      userInfoResource.onUserChange.removeHandler(reset);
      projectsService.onActiveProjectChange.removeHandler(projectChanged);
    };

    makeObservable<this, 'context'>(this, {
      context: observable,
    });
  }

  setContext(context: IAIChatContextInfo | null): void {
    if (this.retired) {
      return;
    }

    this.context = context;
    this.onContextChange.execute(this.context);
  }

  getContext(): IAIChatContextInfo | null {
    const context = this.connectionSchemaManagerService.activeExecutionContext;

    if (context) {
      return this.transformContext(context);
    }

    return null;
  }

  override register(): void | Promise<void> {
    this.releaseContextObservation?.();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let previous = this.getContext();

    const requestSync = () => {
      timer ??= setTimeout(() => {
        timer = undefined;
        const next = this.getContext();
        const changed = next && (!previous || !this.isContextsEqual(previous, next));
        previous = next;

        if (changed && (!this.context || !this.isContextsEqual(this.context, next))) {
          this.setContext(next);
        }
      }, SYNC_CONTEXT_DELAY);
    };

    const observeDetails = () => this.observeActiveContextDetails(requestSync);
    let releaseDetails = observeDetails();
    const releaseTab = this.connectionSchemaManagerService.activeTabObservation.subscribe(() => {
      releaseDetails();
      releaseDetails = observeDetails();
      requestSync();
    });

    this.releaseContextObservation = () => {
      releaseTab();
      releaseDetails();
      clearTimeout(timer);
    };
  }

  private observeActiveContextDetails(requestSync: () => void): () => void {
    const activeTab = this.connectionSchemaManagerService.activeTabObservation;
    const active = activeTab.getSnapshot();
    const tab = active?.tab;

    if (!active?.handler || !tab || !isSQLEditorTab(tab)) {
      return reaction(() => this.connectionSchemaManagerService.activeExecutionContext, requestSync);
    }

    let releaseSource: (() => void) | undefined;
    let releaseContext: (() => void) | undefined;
    const releaseEditor = reaction(
      () => tab.handlerState.editorId,
      (editorId, previousId) => {
        releaseSource?.();
        releaseContext?.();

        const observeContext = () => reaction(() => this.sqlDataSourceService.getDataSourceSnapshot(editorId)?.executionContext, requestSync);
        releaseContext = observeContext();
        releaseSource = this.sqlDataSourceService.subscribeDataSource(editorId, () => {
          if (activeTab.getSnapshot() === active && tab.handlerState.editorId === editorId) {
            releaseContext?.();
            releaseContext = observeContext();
            requestSync();
          }
        });

        if (previousId !== undefined) {
          requestSync();
        }
      },
      { fireImmediately: true },
    );

    return () => {
      releaseEditor();
      releaseSource?.();
      releaseContext?.();
    };
  }

  private transformContext(executionContext: IConnectionExecutionContextInfo): IAIChatContextInfo {
    return {
      connectionKey: createConnectionParam(executionContext.projectId, executionContext.connectionId),
      catalog: executionContext.defaultCatalog,
      schema: executionContext.defaultSchema,
    };
  }

  private isContextsEqual(contextA: IAIChatContextInfo, contextB: IAIChatContextInfo): boolean {
    return (
      isConnectionInfoParamEqual(contextA.connectionKey, contextB.connectionKey) &&
      contextA.catalog === contextB.catalog &&
      contextA.schema === contextB.schema
    );
  }

  override dispose(): void {
    this.retired = true;
    this.releaseIdentity();
    this.context = null;
    this.releaseContextObservation?.();
    this.releaseContextObservation = undefined;
  }
}
