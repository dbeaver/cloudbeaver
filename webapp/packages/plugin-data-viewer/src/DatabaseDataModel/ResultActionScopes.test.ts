/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Layer, ManagedRuntime } from 'effect';
import { expect, test, vi } from 'vitest';

import { createService } from '@cloudbeaver/core-di';
import type { ResultDataFormat } from '@cloudbeaver/core-sdk';

import { DatabaseDataActions } from './DatabaseDataActions.js';
import type { IDatabaseDataActions } from './IDatabaseDataActions.js';
import type { IDatabaseDataResult } from './IDatabaseDataResult.js';
import type { IDatabaseDataSource } from './IDatabaseDataSource.js';
import { ResultActionFactories, resultAction, resultActionLayer } from './ResultActionFactory.js';
import { ResultActionScope, ResultActionScopes } from './ResultActionScopes.js';

test('removing a result preserves its siblings and app runtime shutdown releases all remaining actions', async () => {
  await using runtime = ManagedRuntime.make(ResultActionScopes.layer);
  const { openSource } = runtime.runSync(ResultActionScopes);
  const source = runtime.runSync(openSource);
  const secondSource = runtime.runSync(openSource);
  const first = runtime.runSync(ResultActionScope.open(source));
  const second = runtime.runSync(ResultActionScope.open(source));
  const third = runtime.runSync(ResultActionScope.open(secondSource));
  const create = vi.fn(() => ({ dispose: vi.fn() }));
  const firstAction = runtime.runSync(first.getOrCreate('shared-key', create));
  const secondAction = runtime.runSync(second.getOrCreate('shared-key', create));
  const thirdAction = runtime.runSync(third.getOrCreate('shared-key', create));

  await runtime.runPromise(first.close());
  expect(firstAction.dispose).toHaveBeenCalledOnce();
  expect(secondAction.dispose).not.toHaveBeenCalled();
  expect(thirdAction.dispose).not.toHaveBeenCalled();
  expect(runtime.runSync(second.getOrCreate('shared-key', create))).toBe(secondAction);
  expect(() => runtime.runSync(first.getOrCreate('shared-key', create))).toThrow('scope is closed');
  expect(create).toHaveBeenCalledTimes(3);

  await runtime.dispose();
  expect(firstAction.dispose).toHaveBeenCalledOnce();
  expect(secondAction.dispose).toHaveBeenCalledOnce();
  expect(thirdAction.dispose).toHaveBeenCalledOnce();
});

test('shares layered actions through their aliases and releases only the actions owned by a closed result', async () => {
  class Action {
    readonly dispose = vi.fn();
    readonly resultIndex = 0;
    readonly updateResult = vi.fn();
    readonly updateResults = vi.fn();
    readonly afterResultUpdate = vi.fn();

    constructor(
      readonly source: IDatabaseDataSource,
      readonly result: IDatabaseDataResult,
    ) {}
  }

  class ExtensionAction extends Action {
    constructor(
      source: IDatabaseDataSource,
      result: IDatabaseDataResult,
      readonly base: Action,
    ) {
      super(source, result);
    }
  }

  const alias = createService<Action>('test-action-alias');
  const baseLayer = resultActionLayer(resultAction(Action, ({ source, result }) => new Action(source, result)));
  const extensionLayer = resultActionLayer(
    resultAction(ExtensionAction, ({ source, result, getAction }) => new ExtensionAction(source, result, getAction(alias))),
  );

  await using runtime = ManagedRuntime.make(Layer.mergeAll(ResultActionScopes.layer, baseLayer, extensionLayer));
  const dataFormat = 'resultset' as ResultDataFormat;
  const source = { dataFormat } as IDatabaseDataSource;
  const { openSource } = runtime.runSync(ResultActionScopes);
  const actions: IDatabaseDataActions<unknown, IDatabaseDataResult> = new DatabaseDataActions(
    source,
    runtime.runSync(ResultActionFactories),
    runtime,
    runtime.runSync(openSource),
  );

  const result = (id: string): IDatabaseDataResult => ({ id, uniqueResultId: id, dataFormat, loadedFully: true, count: 0, data: null });
  const first = result('first');
  const second = result('second');

  actions.registerAction(alias, Action).updateResults([first, second]);
  const firstExtension = actions.get(first, ExtensionAction);
  const secondExtension = actions.get(second, ExtensionAction);
  expect(actions.get(first, Action)).toBe(firstExtension.base);
  expect(actions.get(first, alias)).toBe(firstExtension.base);
  expect(firstExtension.base).not.toBe(secondExtension.base);

  actions.updateResults([second]);
  expect(firstExtension.dispose).toHaveBeenCalledOnce();
  expect(firstExtension.base.dispose).toHaveBeenCalledOnce();
  expect(actions.get(second, alias)).toBe(secondExtension.base);
  expect(secondExtension.dispose).not.toHaveBeenCalled();
  expect(secondExtension.base.dispose).not.toHaveBeenCalled();

  await runtime.dispose();
  expect(firstExtension.dispose).toHaveBeenCalledOnce();
  expect(firstExtension.base.dispose).toHaveBeenCalledOnce();
  expect(secondExtension.dispose).toHaveBeenCalledOnce();
  expect(secondExtension.base.dispose).toHaveBeenCalledOnce();
});
