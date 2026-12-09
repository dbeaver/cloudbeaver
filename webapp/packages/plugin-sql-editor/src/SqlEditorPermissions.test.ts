/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Effect, Layer, Option } from 'effect';
import { expect, test, vi } from 'vitest';

import { SqlEditorConnectionLookup, SqlEditorPermissions, SqlEditorScriptSettings } from './SqlEditorPermissions.js';

test.each([
  { connection: 'missing', restricted: Option.none(), enabled: true, allowed: false },
  { connection: 'restricted', restricted: Option.some(true), enabled: true, allowed: false },
  { connection: 'unrestricted', restricted: Option.some(false), enabled: false, allowed: false },
  { connection: 'unrestricted', restricted: Option.some(false), enabled: true, allowed: true },
])('checks script execution on a $connection connection with settings enabled=$enabled', ({ restricted, enabled, allowed }) => {
  const key = { projectId: 'project', connectionId: 'connection' };
  const isScriptRestricted = vi.fn(() => Effect.succeed(restricted));
  const layer = SqlEditorPermissions.layer.pipe(
    Layer.provide(
      Layer.merge(
        Layer.succeed(SqlEditorConnectionLookup, { isScriptRestricted }),
        Layer.succeed(SqlEditorScriptSettings, { scriptExecutionEnabled: Effect.succeed(enabled) }),
      ),
    ),
  );

  const check = Effect.flatMap(SqlEditorPermissions, permissions => permissions.isScriptExecutionEnabled(key));

  expect(Effect.runSync(check.pipe(Effect.provide(layer)))).toBe(allowed);
  expect(isScriptRestricted).toHaveBeenCalledExactlyOnceWith(key);
});
