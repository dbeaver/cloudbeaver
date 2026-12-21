/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context } from 'effect';
import {
  Bootstrap,
  ModuleRegistry,
  value,
  type ApplicationServices,
  type RegisterAfterBootstrap,
  type RegisterBootstrapSlot,
} from '@cloudbeaver/core-di';
import { ApplicationRegistration } from '@cloudbeaver/core-root/Effect/compatibility/ApplicationRegistration.js';

import { acquireSupportInstructionSlot } from './Effect/acquireSupportInstructionSlot.js';
import { registerLocale } from './LocaleService.js';
import type { SupportInstructionSlot } from './SupportInstructionSlot.js';
import { SupportService } from './SupportService.js';

function bindSupportService(slot: SupportInstructionSlot): SupportService {
  return Object.defineProperty(new SupportService(), 'supportInstruction', {
    configurable: true,
    enumerable: true,
    get: () => slot.supportInstruction,
    set: (value: SupportInstructionSlot['supportInstruction']) => {
      slot.supportInstruction = value;
    },
  });
}

export default ModuleRegistry.add({
  name: '@cloudbeaver/core-support',

  configure: (
    serviceCollection,
    _registerAfterBootstrap?: RegisterAfterBootstrap,
    registerBootstrapSlot?: RegisterBootstrapSlot,
    services?: ApplicationServices,
  ) => {
    const registration = services && Context.getOrUndefined(services, ApplicationRegistration.context);

    if (registerBootstrapSlot && registration) {
      serviceCollection.addTransient(SupportService, value(bindSupportService(acquireSupportInstructionSlot(registration))));

      registerBootstrapSlot(registerLocale);
    } else {
      serviceCollection.addSingleton(SupportService).addSingleton(Bootstrap, registerLocale);
    }
  },
});
