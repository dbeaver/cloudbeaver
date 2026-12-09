/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Context, Effect, Layer } from 'effect';

import { Bootstrap } from '@cloudbeaver/core-di';

import { AppClipboard, type ClipboardService } from './ClipboardService.js';

export class ClipboardBootstrap extends Bootstrap {
  constructor(private readonly clipboardService: ClipboardService) {
    super();
  }

  override async load(): Promise<void> {
    await this.clipboardService.tryActivateClipboard();
  }
}

export class ClipboardStartup extends Context.Service<ClipboardStartup, Effect.Effect<ClipboardBootstrap>>()('@cloudbeaver/core-ui/ClipboardStartup') {
  static readonly layer = Layer.effect(
    ClipboardStartup,
    Effect.gen(function* makeClipboardStartup() {
      const clipboard = yield* AppClipboard;

      return yield* Effect.cached(Effect.map(clipboard.service, service => new ClipboardBootstrap(service)));
    }),
  );
}
