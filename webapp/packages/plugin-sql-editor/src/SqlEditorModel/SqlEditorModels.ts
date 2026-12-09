/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Cause, Context, Effect, Exit, Layer, Scope } from 'effect';
import { observable } from 'mobx';

import type { ISqlEditorTabState } from '../ISqlEditorTabState.js';
import type { QueryDataSource } from '../QueryDataSource.js';
import type { ISqlEditorModel } from './ISqlEditorModel.js';

export class SqlEditorModelFactory extends Context.Service<
  SqlEditorModelFactory,
  { readonly create: <T extends QueryDataSource>() => ISqlEditorModel<T> }
>()('@cloudbeaver/plugin-sql-editor/SqlEditorModelFactory') {}

export class SqlEditorModels extends Context.Service<
  SqlEditorModels,
  {
    readonly getOrCreate: <T extends QueryDataSource>(state: ISqlEditorTabState) => Effect.Effect<ISqlEditorModel<T>>;
    readonly destroy: (editorId: string) => Effect.Effect<void>;
  }
>()('@cloudbeaver/plugin-sql-editor/SqlEditorModels') {
  static readonly layer = Layer.effect(
    SqlEditorModels,
    Effect.gen(function* makeSqlEditorModels() {
      const factory = yield* SqlEditorModelFactory;
      const parentScope = yield* Effect.scope;
      const models = observable.map<string, { model: ISqlEditorModel<any>; scope: Scope.Closeable }>(undefined, { deep: false });
      yield* Effect.addFinalizer(() => Effect.sync(() => models.clear()));

      const getOrCreate = Effect.fnUntraced(function* getOrCreate<T extends QueryDataSource>(state: ISqlEditorTabState) {
        const existing = models.get(state.editorId);

        if (existing) {
          return existing.model as ISqlEditorModel<T>;
        }

        const scope = yield* Scope.fork(parentScope);
        const model = yield* Effect.acquireRelease(
          Effect.sync(() => factory.create<T>()),
          model => Effect.sync(() => model[Symbol.dispose]()).pipe(Effect.catchCause(cause => Effect.sync(() => console.error(Cause.squash(cause))))),
        ).pipe(
          Effect.tap(model => Effect.sync(() => model.setState(state))),
          Scope.provide(scope),
          Effect.onExit(exit => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
        );

        models.set(state.editorId, { model, scope });

        return model;
      });

      const destroy = Effect.fnUntraced(function* destroy(editorId: string) {
        const existing = models.get(editorId);

        if (existing) {
          models.delete(editorId);
          yield* Scope.close(existing.scope, Exit.void);
        }
      });

      return SqlEditorModels.of({ getOrCreate, destroy });
    }),
  );
}
