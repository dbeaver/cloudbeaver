/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { NotificationService } from './NotificationService.js';
import { LocaleService } from './LocaleService.js';
import { ExceptionsCatcherService } from './ExceptionsCatcherService.js';
import { EventsSettingsService } from './EventsSettingsService.js';

export default Layer.module(
  ExceptionsCatcherService,
  LocaleService,
  EventsSettingsService,
  NotificationService,
);
