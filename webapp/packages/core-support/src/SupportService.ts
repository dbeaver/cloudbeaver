/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Context, Layer } from 'effect';

export class SupportService {
  supportInstruction: (() => React.FC) | null;

  constructor() {
    this.supportInstruction = null;
  }

  registerSupportInstruction(componentGetter: (() => React.FC) | null): void {
    this.supportInstruction = componentGetter;
  }
}

export class SupportInstructions extends Context.Service<SupportInstructions, SupportService>()('@cloudbeaver/core-support/SupportInstructions') {
  static readonly layer = Layer.sync(SupportInstructions, () => new SupportService());
}
