/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { describe, expect, it } from 'vitest';

import { type ConnectionInfoResource, EConnectionFeature, type IConnectionInfoParams } from '@cloudbeaver/core-connections';
import type { ServerConfigResource, SessionPermissionsResource } from '@cloudbeaver/core-root';

import { DataViewerService } from './DataViewerService.js';
import type { DataViewerSettingsService } from './DataViewerSettingsService.js';

const connectionKey = {} as IConnectionInfoParams;

function createService(sqlFilterEnabled: boolean, distributed: boolean, queryAllowed: boolean, restricted = false): DataViewerService {
  const settings = { sqlFilterEnabled } as DataViewerSettingsService;
  const permissions = { has: () => queryAllowed } as unknown as SessionPermissionsResource;
  const connections = {
    get: () => ({ features: restricted ? [EConnectionFeature.restrictScriptExecute] : [] }),
  } as unknown as ConnectionInfoResource;

  const serverConfig = { distributed } as ServerConfigResource;

  return new DataViewerService(settings, permissions, connections, serverConfig);
}

describe('DataViewerService SQL filter access', () => {
  it('allows Community sessions when script execution is enabled', () => {
    expect(createService(true, false, false).isSqlFilterEnabled(connectionKey)).toBe(true);
  });

  it('respects global, distributed-session, and connection restrictions', () => {
    expect(createService(false, false, true).isSqlFilterEnabled(connectionKey)).toBe(false);
    expect(createService(true, true, false).isSqlFilterEnabled(connectionKey)).toBe(false);
    expect(createService(true, true, true).isSqlFilterEnabled(connectionKey)).toBe(true);
    expect(createService(true, true, true, true).isSqlFilterEnabled(connectionKey)).toBe(false);
  });
});
