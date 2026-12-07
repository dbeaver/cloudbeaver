/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Context, Layer } from 'effect';

export abstract class ApplicationRegistration {
  abstract acquire<Out, In>(layer: Layer.Layer<Out, never, In>, inputs: Context.Context<In>): Context.Context<Out>;
}
