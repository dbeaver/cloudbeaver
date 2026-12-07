/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import type { NavigationService } from './NavigationService.js';
import { OptionsPanelService } from './OptionsPanelService.js';

export class OptionsPanelNavigation extends Context.Service<OptionsPanelNavigation, NavigationService>()('cloudbeaver/OptionsPanelNavigation') {}

export class ApplicationOptionsPanel extends Context.Service<ApplicationOptionsPanel, OptionsPanelService>()('cloudbeaver/ApplicationOptionsPanel') {}

export const optionsPanelLayer = Layer.effect(
  ApplicationOptionsPanel,
  Effect.gen(function* acquireOptionsPanel() {
    const navigation = yield* OptionsPanelNavigation;

    return yield* Effect.acquireRelease(
      Effect.sync(() => new OptionsPanelService(navigation)),
      panel => Effect.sync(() => panel[Symbol.dispose]()),
    );
  }),
);
