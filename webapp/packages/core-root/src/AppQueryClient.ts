/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { QueryClient } from '@tanstack/query-core';

import { Disposable, injectable } from '@cloudbeaver/core-di';

import { SessionExpireService } from './SessionExpireService.js';

@injectable(() => [SessionExpireService])
export class AppQueryClient extends Disposable {
  readonly client = new QueryClient();
  private readonly clear = () => this.client.clear();

  constructor(private readonly sessionExpireService: SessionExpireService) {
    super();
    sessionExpireService.onSessionExpire.addHandler(this.clear);
  }

  override dispose(): void {
    this.sessionExpireService.onSessionExpire.removeHandler(this.clear);
    this.clear();
  }
}
