/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { SessionLogsResource } from './SessionLogsResource.js';
import { SessionLogsEventHandler } from './SessionLogsEventHandler.js';
import { LogViewerService } from './LogViewer/LogViewerService.js';
import { LogViewerBootstrap } from './LogViewer/LogViewerBootstrap.js';
import { LogViewerSettingsService } from './LogViewer/LogViewerSettingsService.js';
import { LocaleService } from './LocaleService.js';

export default Layer.module(
  LogViewerSettingsService,
  SessionLogsResource,
  LocaleService,
  LogViewerBootstrap,
  SessionLogsEventHandler,
  LogViewerService,
);
