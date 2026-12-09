/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';

import type { AppAuthService } from '@cloudbeaver/core-authentication';
import { CachedDataResource } from '@cloudbeaver/core-resource';
import { ServerEventId, type SessionDataResource } from '@cloudbeaver/core-root';
import type { GraphQLService, LogEntry } from '@cloudbeaver/core-sdk';
import { uuid } from '@cloudbeaver/core-utils';

import type { LogViewerSettingsService } from './LogViewer/LogViewerSettingsService.js';
import type { SessionLogsEventHandler } from './SessionLogsEventHandler.js';

export interface ILogEntry extends LogEntry {
  id: string;
}

export class SessionLogsResource extends CachedDataResource<ILogEntry[]> {
  private readonly onSessionUpdated = () => this.clear();
  private readonly unsubscribe: () => void;

  constructor(
    private readonly graphQLService: GraphQLService,
    private readonly logViewerSettingsService: LogViewerSettingsService,
    private readonly sessionDataResource: SessionDataResource,
    appAuthService: AppAuthService,
    sessionLogsEventHandler: SessionLogsEventHandler,
  ) {
    super(() => []);
    const stopSync = this.sync(
      sessionDataResource,
      () => {},
      () => {},
    );

    sessionDataResource.onDataUpdate.addHandler(this.onSessionUpdated);

    const stopAuthentication = appAuthService.subscribeAuthentication(this);

    const unsubscribe = sessionLogsEventHandler.onEvent(
      ServerEventId.CbSessionLogUpdated,
      () => {
        this.markOutdated();
      },
      undefined,
      this,
    );
    this.unsubscribe = () => {
      unsubscribe();
      stopAuthentication();
      stopSync();
    };
  }

  releaseListeners(): void {
    this.sessionDataResource.onDataUpdate.removeHandler(this.onSessionUpdated);
    this.unsubscribe();
  }

  protected async loader(): Promise<ILogEntry[]> {
    const maxLogRecords = this.logViewerSettingsService.maxLogRecords;
    const batchSize = this.logViewerSettingsService.logBatchSize;

    const { log } = await this.graphQLService.sdk.readSessionLog({
      maxEntries: batchSize,
      clearEntries: true,
    });

    const logs = log.map<ILogEntry>(item => ({
      ...item,
      id: uuid(),
    }));

    runInAction(() => {
      this.data.unshift(...logs.reverse());

      if (this.data.length > maxLogRecords) {
        this.data.splice(maxLogRecords, this.data.length - maxLogRecords);
      }
    });

    return this.data;
  }
}
