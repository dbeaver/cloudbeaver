/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Dependency, ModuleRegistry, proxy } from '@cloudbeaver/core-di';

import { AIProfileCredentialsService } from './AIProfileCredentials/AIProfileCredentialsService.js';
import { AIProfileAuthorizationService } from './AIProfileCredentials/AIProfileAuthorizationService.js';
import { AIProfileCredentialsFormService } from './AIProfileCredentials/AIProfileCredentialsFormService.js';
import { AIProfilesResource } from './AIProfilesResource.js';
import { AIDefaultProfileService } from './AIDefaultProfileService.js';

export default ModuleRegistry.add({
  name: '@cloudbeaver/plugin-ai-profiles',

  configure: serviceCollection => {
    serviceCollection
      .addSingleton(Dependency, proxy(AIProfilesResource))
      .addSingleton(AIProfilesResource)
      .addSingleton(Dependency, proxy(AIDefaultProfileService))
      .addSingleton(AIDefaultProfileService)
      .addSingleton(AIProfileCredentialsFormService)
      .addSingleton(AIProfileAuthorizationService)
      .addSingleton(AIProfileCredentialsService);
  },
});
