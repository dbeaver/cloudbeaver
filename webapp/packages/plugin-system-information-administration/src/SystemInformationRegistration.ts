/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { createScopedWork } from '@cloudbeaver/core-root/Effect/lifecycle/createScopedWork.js';

export const systemInformationTab = {
  key: 'system-information',
  name: 'plugin_system_information_administration_tab_title',
  order: 2,
} as const;

export class SystemInformationRegistration extends Context.Service<SystemInformationRegistration>()('cloudbeaver/SystemInformationRegistration', {
  make: Effect.gen(function* makeSystemInformationRegistration() {
    const scope = yield* Effect.scope;
    let active = true;
    const retire = () => {
      active = false;
    };

    yield* Effect.addFinalizer(() => Effect.sync(retire));

    return {
      tab: systemInformationTab,
      isActive: () => active,
      runRead: createScopedWork(scope, () => active),
      retire,
    };
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
