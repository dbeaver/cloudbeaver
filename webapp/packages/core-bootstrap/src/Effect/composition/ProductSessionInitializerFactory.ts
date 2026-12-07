/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { EffectSessionInitializer } from '@cloudbeaver/core-root/Effect/lifecycle/EffectSession.js';
import type { GraphQLTransport } from '@cloudbeaver/core-sdk/effect';
import type { Context } from 'effect';

export type ProductSessionInitializerFactory = (transport: Context.Service.Shape<typeof GraphQLTransport>) => EffectSessionInitializer<unknown>;
