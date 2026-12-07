/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';
import { Context, Effect, Layer } from 'effect';

import type { SupportInstructionSlot } from '../SupportInstructionSlot.js';

class ApplicationSupportInstructions extends Context.Service<ApplicationSupportInstructions, SupportInstructionSlot>()(
  'cloudbeaver/ApplicationSupportInstructions',
) {}

const supportInstructionSlotLayer = Layer.effect(
  ApplicationSupportInstructions,
  Effect.gen(function* createSupportInstructionSlot() {
    let active = true;
    let instruction: SupportInstructionSlot['supportInstruction'] = null;

    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        active = false;
        instruction = null;
      }),
    );

    return {
      get supportInstruction() {
        return instruction;
      },
      set supportInstruction(next) {
        if (active) {
          instruction = next;
        }
      },
    } satisfies SupportInstructionSlot;
  }),
);

export function acquireSupportInstructionSlot(registration: ApplicationRegistration): SupportInstructionSlot {
  return Context.get(registration.acquire(supportInstructionSlotLayer, Context.empty()), ApplicationSupportInstructions);
}
