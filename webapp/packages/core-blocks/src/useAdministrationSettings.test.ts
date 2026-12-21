/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, describe, expect, test, vitest } from 'vitest';
import { renderHook } from '@testing-library/react';

import { EAdminPermission, type ServerConfig } from '@cloudbeaver/core-root';

import { useAdministrationSettings } from './useAdministrationSettings.js';
import * as permission from './usePermission.js';
import * as configuration from './useServerConfig.js';

describe('useAdministrationSettings', () => {
  afterEach(() => {
    vitest.restoreAllMocks();
  });

  test.each([
    { admin: true, adminSave: true, publicSave: false, setup: false, enabled: true },
    { admin: false, adminSave: true, publicSave: false, setup: false, enabled: false },
    { admin: false, adminSave: true, publicSave: true, setup: false, enabled: true },
    { admin: false, adminSave: false, publicSave: false, setup: true, enabled: true },
    { admin: false, adminSave: false, publicSave: false, setup: false, enabled: false },
    { admin: true, adminSave: false, publicSave: true, setup: false, enabled: false },
    { admin: false, adminSave: false, publicSave: true, setup: false, enabled: false },
  ])('credentials: admin=$admin adminSave=$adminSave publicSave=$publicSave setup=$setup', ({ admin, adminSave, publicSave, setup, enabled }) => {
    const check = vitest.spyOn(permission, 'usePermission').mockReturnValue(admin);
    const config = vitest.spyOn(configuration, 'useServerConfig').mockReturnValue({
      data: {
        configurationMode: setup,
        adminCredentialsSaveEnabled: adminSave,
        publicCredentialsSaveEnabled: publicSave,
      } as ServerConfig,
    });

    const { result } = renderHook(() => useAdministrationSettings());

    expect(config).toHaveBeenCalled();
    expect(check).toHaveBeenCalledWith(EAdminPermission.admin);
    expect(result.current.credentialsSavingEnabled).toBe(enabled);
  });
});
