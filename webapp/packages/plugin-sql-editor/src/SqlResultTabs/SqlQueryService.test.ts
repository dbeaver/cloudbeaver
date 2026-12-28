/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { action } from 'mobx';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DialogueStateResult } from '@cloudbeaver/core-dialogs';
import { AutoRunningTask } from '@cloudbeaver/core-executor';
import { AsyncTaskInfoService, AsyncTaskInfoEventHandler, SessionEventSource, SessionExpireService } from '@cloudbeaver/core-root';
import { GraphQLService, ResultDataFormat } from '@cloudbeaver/core-sdk';
import { TableViewerStorageService } from '@cloudbeaver/plugin-data-viewer';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { QueryDataSource } from '../QueryDataSource.js';
import { SqlQueryResultService } from './SqlQueryResultService.js';
import { SqlQueryService } from './SqlQueryService.js';
import { SqlScriptErrorService } from './SqlScriptErrorService.js';

function stub<T>(values: Partial<NoInfer<T>> = {}): T {
  return values as T;
}

function createScript() {
  const storage = new TableViewerStorageService();
  const environment = { gqlEndpoint: 'http://localhost/api/gql', wsEndpoint: 'ws://localhost/api/ws' };
  const graphql = new GraphQLService(environment);
  const execute = vi
    .spyOn(graphql.sdk, 'asyncSqlExecuteQuery')
    .mockImplementation(({ query }) => Promise.resolve({ taskInfo: { id: query, running: false } }));

  vi.spyOn(graphql.sdk, 'getSqlExecuteTaskResults').mockResolvedValue({ result: { duration: 1, results: [] } });
  vi.spyOn(graphql.sdk, 'getAsyncTaskInfo').mockImplementation(({ taskId }) => Promise.resolve({ taskInfo: { id: taskId, running: false } }));

  const unsubscribe = vi.fn();
  const handler = new AsyncTaskInfoEventHandler(new SessionEventSource(new SessionExpireService(graphql), environment));
  const connect = vi.spyOn(handler.eventsSubject, 'connect').mockReturnValue(stub({ unsubscribe }));
  const tasks = new AsyncTaskInfoService(graphql, handler);
  const context = { id: 'context', projectId: 'project', connectionId: 'connection' };
  const execution = {
    context,
    run: <T>(run: () => Promise<T>, cancel: () => Promise<void>, end: () => void) => new AutoRunningTask(run, cancel).finally(end),
  };

  const actions = { registerAction: vi.fn().mockReturnThis(), updateResults: vi.fn() };

  const service = new SqlQueryService(
    stub({ createScope: vi.fn().mockReturnValue({ serviceProvider: { getService: () => actions } }) }),
    storage,
    graphql,
    stub({ logException: vi.fn() }),
    stub({ load: vi.fn().mockResolvedValue({ supportedDataFormats: [ResultDataFormat.Resultset] }) }),
    stub({ get: vi.fn().mockReturnValue(execution) }),
    new SqlQueryResultService(storage),
    tasks,
    stub({ trackTableDataUpdate: vi.fn() }),
    stub({ trackDataAccess: vi.fn() }),
    stub({ get: vi.fn().mockReturnValue({ executionContext: context }) }),
    stub({ getDefaultRowsCount: () => 100 }),
    stub(),
    handler,
    stub({ isScriptExecutionEnabled: () => true }),
  );

  const openDialog = vi.fn();
  const errorService = new SqlScriptErrorService(service, stub({ open: openDialog }));
  errorService.register();

  return { service, execute, connect, unsubscribe, tasks, storage, openDialog, errorService };
}

function createEditor(editorId = 'editor'): ISqlEditorTabState {
  return {
    editorId,
    datasourceKey: 'source',
    order: 0,
    tabs: [],
    resultGroups: [],
    resultTabs: [],
    statisticsTabs: [],
    modeState: [],
  };
}

describe('SqlQueryService.executeQueries', () => {
  let script: ReturnType<typeof createScript>;

  beforeEach(() => {
    // The application normally configures MobX during bootstrap. Keep this change local to the test.
    const setOptions = action(QueryDataSource.prototype.setOptions);
    vi.spyOn(QueryDataSource.prototype, 'setOptions').mockImplementation(setOptions);
    vi.stubGlobal('_ROOT_URI_', '{ROOT_URI}');
    script = createScript();
  });

  afterEach(async () => {
    for (const model of script.storage.values) {
      await model.dispose();
    }

    script.errorService[Symbol.dispose]();
    script.tasks.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps a single task subscription between statements and releases it after the script', async () => {
    const { service, connect, unsubscribe, execute } = script;
    const queries = ['first', 'second', 'third'];

    await service.executeQueries(createEditor(), queries, {
      onQueryExecuted: () => expect(unsubscribe).not.toHaveBeenCalled(),
    });

    expect(execute.mock.calls.map(([args]) => args.query)).toEqual(queries);
    expect(connect).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('keeps the first script subscribed while another editor finishes during an error dialog', async () => {
    const { service, execute, connect, unsubscribe, openDialog } = script;
    execute.mockRejectedValueOnce(new Error('Query failed'));
    openDialog.mockImplementationOnce(async () => {
      await service.executeQueries(createEditor('other'), ['other query']);
      return { status: DialogueStateResult.Resolved, result: 'skip' };
    });

    await service.executeQueries(createEditor(), ['first', 'second']);

    expect(execute.mock.calls.map(([args]) => args.query)).toEqual(['first', 'other query', 'second']);
    expect(connect).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('does not subscribe for an empty script', async () => {
    await script.service.executeQueries(createEditor(), []);

    expect(script.connect).not.toHaveBeenCalled();
    expect(script.unsubscribe).not.toHaveBeenCalled();
  });

  it.each([
    ['retry', ['first', 'first', 'second']],
    ['skip', ['first', 'second']],
    ['skip-all', ['first', 'second']],
    ['stop', ['first']],
  ] as const)('keeps the subscription until the script handles %s', async (result, expected) => {
    const { service, connect, unsubscribe, execute, openDialog } = script;
    execute.mockRejectedValueOnce(new Error('Query failed'));
    openDialog.mockResolvedValue({ status: DialogueStateResult.Resolved, result });

    await service.executeQueries(createEditor(), ['first', 'second']);

    expect(openDialog).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledAfter(openDialog);
    expect(execute.mock.calls.map(([args]) => args.query)).toEqual(expected);
    expect(connect).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('releases the subscription on cancellation without starting the next statement', async () => {
    const { service, execute, unsubscribe, openDialog, storage } = script;
    execute.mockImplementationOnce(async () => {
      await storage.values[0]!.cancel();
      throw new Error('Cancelled');
    });

    await service.executeQueries(createEditor(), ['first', 'second']);

    expect(execute).toHaveBeenCalledOnce();
    expect(openDialog).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('releases the subscription if the script throws between statements', async () => {
    const { service, unsubscribe } = script;

    await expect(
      service.executeQueries(createEditor(), ['first', 'second'], {
        onQueryExecuted() {
          throw new Error('Interrupted');
        },
      }),
    ).rejects.toThrow('Interrupted');

    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});
