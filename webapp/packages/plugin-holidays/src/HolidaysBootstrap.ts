/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ChristmasService } from './Christmas/ChristmasService.js';
import { HolidaysService } from './HolidaysService.js';

@injectable(() => [ChristmasService, HolidaysService])
export class HolidaysBootstrap extends Bootstrap {
  constructor(
    private readonly christmasService: ChristmasService,
    private readonly holidaysService: HolidaysService,
  ) {
    super();
  }

  override register(): void {
    this.christmasService.register();
    this.holidaysService.register();
  }
}
