/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { AIDefaultProfileService } from './AIDefaultProfileService.js';

type AIDefaultProfileInputs = ConstructorParameters<typeof AIDefaultProfileService>;

export class AIDefaultProfileRegistrationInputs extends Context.Service<AIDefaultProfileRegistrationInputs, AIDefaultProfileInputs>()(
  'cloudbeaver/AIDefaultProfileRegistrationInputs',
) {}

export function activateAIDefaultProfile(inputs: AIDefaultProfileInputs): AIDefaultProfileService {
  const service = new AIDefaultProfileService(...inputs);

  try {
    service.register();
  } catch (error) {
    try {
      service[Symbol.dispose]();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Default AI profile settings registration failed');
    }

    throw error;
  }

  return service;
}

export class AIDefaultProfileRegistration extends Context.Service<AIDefaultProfileRegistration, AIDefaultProfileService>()(
  'cloudbeaver/AIDefaultProfileRegistration',
) {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* acquireAIDefaultProfileRegistration() {
      const inputs = yield* AIDefaultProfileRegistrationInputs;

      return yield* Effect.acquireRelease(
        Effect.sync(() => activateAIDefaultProfile(inputs)),
        service => Effect.sync(() => service[Symbol.dispose]()),
      );
    }),
  );
}
