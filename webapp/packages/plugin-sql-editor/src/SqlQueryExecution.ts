/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ITask } from '@cloudbeaver/core-executor';
import type { AsyncTask } from '@cloudbeaver/core-root';
import type { SqlExecuteInfo } from '@cloudbeaver/core-sdk';

export class SqlQueryExecution {
  readonly result: Promise<SqlExecuteInfo | null>;
  private stopRequested = false;

  constructor(
    readonly serverTask: AsyncTask,
    private readonly scheduled: ITask<SqlExecuteInfo>,
  ) {
    this.result = this.getResult();
  }

  get cancelled(): boolean {
    return this.stopRequested || this.serverTask.cancelled || this.scheduled.cancelled;
  }

  async cancel(): Promise<void> {
    if (!this.serverTask.info) {
      if (!this.serverTask.pending) {
        // Still queued locally. No server task has started.
        await this.scheduled.cancel();
        return;
      }

      // Wait for the server id so a failed cancellation can be retried.
      await this.serverTask.run();
    }

    if (this.serverTask.pending) {
      await this.serverTask.cancelAsync();
    } else {
      // The statement finished while the confirmation was open. Stop the script after fetching its result.
      this.stopRequested = true;
    }
  }

  async cancelAndWait(): Promise<void> {
    await this.cancel();
    await this.result;
  }

  private async getResult(): Promise<SqlExecuteInfo | null> {
    try {
      const result = await this.scheduled;
      return this.cancelled && !result.results.length ? null : result;
    } catch (error) {
      if (this.scheduled.cancelled && !this.serverTask.info && !this.serverTask.pending) {
        return null;
      }

      throw error;
    }
  }
}
