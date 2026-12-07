/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Schema } from 'effect';

export const SessionAction = Schema.StructWithRest(Schema.Struct({ action: Schema.String }), [Schema.Record(Schema.String, Schema.Json)]);

export type SessionAction = typeof SessionAction.Type;
