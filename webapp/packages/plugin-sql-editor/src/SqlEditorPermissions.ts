/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer, Option } from 'effect';

import type { IConnectionInfoParams } from '@cloudbeaver/core-connections';

export class SqlEditorConnectionLookup extends Context.Service<
  SqlEditorConnectionLookup,
  { readonly isScriptRestricted: (key: IConnectionInfoParams) => Effect.Effect<Option.Option<boolean>> }
>()('@cloudbeaver/plugin-sql-editor/SqlEditorConnectionLookup') {}

export class SqlEditorScriptSettings extends Context.Service<SqlEditorScriptSettings, { readonly scriptExecutionEnabled: Effect.Effect<boolean> }>()(
  '@cloudbeaver/plugin-sql-editor/SqlEditorScriptSettings',
) {}

export class SqlEditorPermissions extends Context.Service<
  SqlEditorPermissions,
  { readonly isScriptExecutionEnabled: (key: IConnectionInfoParams) => Effect.Effect<boolean> }
>()('@cloudbeaver/plugin-sql-editor/SqlEditorPermissions') {
  static readonly layer = Layer.effect(
    SqlEditorPermissions,
    Effect.gen(function* makeSqlEditorPermissions() {
      const connections = yield* SqlEditorConnectionLookup;
      const settings = yield* SqlEditorScriptSettings;

      return SqlEditorPermissions.of({
        isScriptExecutionEnabled: Effect.fnUntraced(function* isScriptExecutionEnabled(key: IConnectionInfoParams) {
          const restricted = yield* connections.isScriptRestricted(key);

          if (Option.isNone(restricted) || restricted.value) {
            return false;
          }

          return yield* settings.scriptExecutionEnabled;
        }),
      });
    }),
  );
}
