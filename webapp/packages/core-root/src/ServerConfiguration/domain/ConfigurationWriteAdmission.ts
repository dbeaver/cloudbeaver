/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, type Effect } from 'effect';

export class ConfigurationWriteAdmission extends Context.Service<
  ConfigurationWriteAdmission,
  {
    readonly run: <A, E, R>(effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  }
>()('cloudbeaver/ConfigurationWriteAdmission') {}
