/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SessionStateFragment } from '@cloudbeaver/core-sdk';
import { SessionState } from '@cloudbeaver/core-sdk/effect/authentication';
import { Schema } from 'effect';

const legacySessionState = Schema.Struct({
  createTime: Schema.String,
  lastAccessTime: Schema.String,
  cacheExpired: Schema.Boolean,
  locale: Schema.String,
  actionParameters: Schema.NullOr(Schema.Json),
  valid: Schema.Boolean,
  remainingTime: Schema.Number,
});

export function toLegacySessionState(snapshot: SessionState): SessionStateFragment {
  const wire = Schema.encodeSync(SessionState)(snapshot);
  const validated = Schema.decodeUnknownSync(legacySessionState)(wire);

  return { ...validated, actionParameters: structuredClone(validated.actionParameters) };
}
