/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { PluginBootstrap } from './PluginBootstrap.js';
import { ServerNodeChangedDialogBootstrap } from './ServerNodeChangedDialog/ServerNodeChangedDialogBootstrap.js';
import { NetworkStateNotificationBootstrap } from './NetworkStateNotification/NetworkStateNotificationBootstrap.js';
import { LocaleService } from './LocaleService.js';
import { DataSynchronizationResolverBootstrap } from './DataSynchronization/DataSynchronizationResolverBootstrap.js';

export default Layer.module(
  DataSynchronizationResolverBootstrap,
  PluginBootstrap,
  ServerNodeChangedDialogBootstrap,
  LocaleService,
  NetworkStateNotificationBootstrap,
);
