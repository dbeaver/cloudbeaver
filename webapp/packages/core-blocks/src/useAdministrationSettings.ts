/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { EAdminPermission, type ServerConfigResource } from '@cloudbeaver/core-root';

import { usePermission } from './usePermission.js';
import { useServerConfig } from './useServerConfig.js';

interface IAdministrationSettings {
  credentialsSavingEnabled: boolean;
}

function getCredentialsSavingSetting(config: ServerConfigResource, isAdmin: boolean) {
  if (config.configurationMode) {
    return true;
  }

  if (!config.adminCredentialsSaveEnabled!) {
    return false;
  }

  if (isAdmin) {
    return true;
  }

  return config.publicCredentialsSaveEnabled!;
}

export function useAdministrationSettings(): IAdministrationSettings {
  const isAdmin = usePermission(EAdminPermission.admin);
  const { resource: serverConfigResource } = useServerConfig();

  return {
    credentialsSavingEnabled: getCredentialsSavingSetting(serverConfigResource, isAdmin),
  };
}
