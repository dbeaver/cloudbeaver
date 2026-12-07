/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, type Effect } from 'effect';

export class ConfigurationWriteReceipt extends Context.Service<
  ConfigurationWriteReceipt,
  {
    readonly enter: Effect.Effect<void>;
    readonly enterAtFetch?: () => void;
    readonly acknowledge: Effect.Effect<void>;
  }
>()('cloudbeaver/ConfigurationWriteReceipt') {}
