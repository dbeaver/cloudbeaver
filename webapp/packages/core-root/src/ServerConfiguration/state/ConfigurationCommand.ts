/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ServerConfigInput } from '@cloudbeaver/core-sdk/effect';

export type ConfigurationCommand =
  | { readonly _tag: 'Configure'; readonly configuration: ServerConfigInput }
  | { readonly _tag: 'UpdateProduct'; readonly configuration: Readonly<Record<string, unknown>> };
