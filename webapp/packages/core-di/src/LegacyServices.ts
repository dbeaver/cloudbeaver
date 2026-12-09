/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context } from 'effect';

import type { IServiceProvider } from './IServiceProvider.js';

/** Compatibility input for live adapters. Do not resolve legacy services during layer construction. */
export class LegacyServices extends Context.Service<LegacyServices, Pick<IServiceProvider, 'getService'>>()('@cloudbeaver/core-di/LegacyServices') {}
