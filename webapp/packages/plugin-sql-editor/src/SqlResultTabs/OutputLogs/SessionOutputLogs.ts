/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { CbDatabaseOutputLogEvent, WsOutputLogInfo } from '@cloudbeaver/core-sdk';

import type { IOutputLogType } from './IOutputLogTypes.js';

export interface IOutputLog extends WsOutputLogInfo {
  severity?: IOutputLogType;
  contextId: string;
  timestamp: number;
}

export const EMPTY_OUTPUT_LOGS: readonly IOutputLog[] = [];

export class SessionOutputLogs {
  private logs = EMPTY_OUTPUT_LOGS;
  private readonly listeners = new Set<() => void>();
  private retired = false;

  constructor(private readonly isCurrent: () => boolean) {}

  readonly getSnapshot = (): readonly IOutputLog[] => (this.active ? this.logs : EMPTY_OUTPUT_LOGS);

  readonly subscribe = (listener: () => void): (() => void) => {
    if (this.active) {
      this.listeners.add(listener);
    }

    return () => {
      this.listeners.delete(listener);
    };
  };

  append({ contextId, eventTimestamp, messages }: CbDatabaseOutputLogEvent): void {
    if (!this.active || messages.length === 0) {
      return;
    }

    const batch = messages.map<IOutputLog>(({ message, severity }) => ({
      message,
      severity: severity as IOutputLogType | undefined,
      contextId,
      timestamp: eventTimestamp,
    }));

    this.publish(this.logs.concat(batch));
  }

  clearContexts(ids: readonly string[]): void {
    if (!this.active) {
      return;
    }

    const removed = new Set(ids);
    const remaining = this.logs.filter(log => !removed.has(log.contextId));

    if (remaining.length !== this.logs.length) {
      this.publish(remaining);
    }
  }

  retire(): void {
    this.retired = true;
    this.publish(EMPTY_OUTPUT_LOGS);
    this.listeners.clear();
  }

  private get active(): boolean {
    return !this.retired && this.isCurrent();
  }

  private publish(logs: readonly IOutputLog[]): void {
    this.logs = logs;

    for (const listener of this.listeners) {
      listener();
    }
  }
}
