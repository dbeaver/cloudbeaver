/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, ManagedRuntime } from 'effect';
import { expect, test, vi } from 'vitest';

import { SyncExecutor } from '@cloudbeaver/core-executor';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import { SQLParser } from '../SQLParser.js';
import { SqlEditorModelFactory, SqlEditorModels } from './SqlEditorModels.js';

function tab(editorId: string): ISqlEditorTabState {
  return { editorId, datasourceKey: '', order: 0, tabs: [], resultGroups: [], resultTabs: [], statisticsTabs: [], modeState: [] };
}

function makeRuntime() {
  const release = vi.fn<(modelId: number) => void>();
  let nextId = 0;
  const factoryLayer = Layer.succeed(SqlEditorModelFactory, {
    create() {
      const id = ++nextId;

      return {
        cursor: { anchor: 0, head: 0 },
        cursorSegment: undefined,
        parser: new SQLParser(),
        state: null,
        dataSource: undefined,
        onUpdate: new SyncExecutor(),
        setState(state: ISqlEditorTabState) {
          if (state.editorId === 'broken') {
            throw new Error('failed to bind tab');
          }
        },
        getResolvedSegment: () => Promise.resolve(undefined),
        [Symbol.dispose]: () => release(id),
        [Symbol.asyncDispose]: () => Promise.resolve(),
      };
    },
  });

  return { runtime: ManagedRuntime.make(SqlEditorModels.layer.pipe(Layer.provide(factoryLayer))), release };
}

test('shares the model per editor and releases each model exactly once', async () => {
  const { runtime, release } = makeRuntime();
  await using owner = runtime;
  const models = owner.runSync(SqlEditorModels);
  const first = owner.runSync(models.getOrCreate(tab('first')));
  const second = owner.runSync(models.getOrCreate(tab('second')));

  expect(first).not.toBe(second);
  expect(owner.runSync(models.getOrCreate(tab('first')))).toBe(first);
  await owner.runPromise(models.destroy('first'));
  await owner.runPromise(models.destroy('first'));
  expect(release.mock.calls).toEqual([[1]]);
  expect(owner.runSync(models.getOrCreate(tab('second')))).toBe(second);
  expect(owner.runSync(models.getOrCreate(tab('first')))).not.toBe(first);

  await owner.dispose();
  expect(release.mock.calls.flat().sort()).toEqual([1, 2, 3]);
});

test('releases an acquired model if binding it to the tab fails', () => {
  const { runtime, release } = makeRuntime();

  return Effect.runPromise(
    Effect.acquireUseRelease(
      Effect.succeed(runtime),
      owner =>
        Effect.sync(() => {
          const models = owner.runSync(SqlEditorModels);

          expect(() => owner.runSync(models.getOrCreate(tab('broken')))).toThrow('failed to bind tab');
          expect(release.mock.calls).toEqual([[1]]);
        }),
      owner => owner.disposeEffect,
    ),
  );
});
