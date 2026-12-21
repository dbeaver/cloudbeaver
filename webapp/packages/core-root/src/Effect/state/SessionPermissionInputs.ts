/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { SessionExpireService } from '../../SessionExpireService.js';

export type SessionPermissionInputs = {
  readonly currentLocale: () => string;
  readonly isExpired: () => boolean;
  readonly expiry: Pick<SessionExpireService, 'expired' | 'subscribeExpired' | 'getExpiredSnapshot'>;
};
