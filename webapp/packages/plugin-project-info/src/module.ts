/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Layer } from '@cloudbeaver/core-di';
import { LocaleService } from './LocaleService.js';
import { ProjectInfoFormOptionsTabBootstrap } from './ProjectInfoForm/Options/ProjectInfoFormOptionsTabBootstrap.js';
import { ProjectInfoFormService } from './ProjectInfoForm/ProjectInfoFormService.js';
import { ProjectInfoOptionsPanelService } from './ProjectInfoForm/ProjectInfoOptionsPanelService.js';
import { ProjectInfoBootstrap } from './ProjectInfoBootstrap.js';

export default Layer.module(
  ProjectInfoBootstrap,
  LocaleService,
  ProjectInfoFormOptionsTabBootstrap,
  ProjectInfoOptionsPanelService,
  ProjectInfoFormService,
);
