/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { TransactionManagerBootstrap } from './TransactionManagerBootstrap.js';
import { TransactionManagerSettingsService } from './TransactionManagerSettingsService.js';
import { TransactionManagerService } from './TransactionManagerService.js';
import { TransactionLogCountResource } from './TransactionLog/TransactionLogCountResource.js';
import { LocaleService } from './LocaleService.js';
import { TransactionLogCountEventHandler } from './TransactionLog/TransactionLogCountEventHandler.js';

export default Layer.module(
  TransactionManagerSettingsService,
  TransactionLogCountResource,
  LocaleService,
  TransactionManagerBootstrap,
  TransactionLogCountEventHandler,
  TransactionManagerService,
);
