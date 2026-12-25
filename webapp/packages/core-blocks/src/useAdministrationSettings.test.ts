/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { afterEach, beforeEach, describe, expect, test, vitest } from 'vitest';
import { renderHook } from '@testing-library/react';

import { EAdminPermission, ServerConfigResource } from '@cloudbeaver/core-root';

import * as resourceModule from './ResourcesHooks/useResource.js';
import { useAdministrationSettings } from './useAdministrationSettings.js';
import * as permissionModule from './usePermission.js';

describe('useAdministrationSettings', () => {
  let mockUsePermission: ReturnType<typeof vitest.fn>;
  let mockUseResource: ReturnType<typeof vitest.fn>;

  beforeEach(() => {
    mockUsePermission = vitest.spyOn(permissionModule, 'usePermission');
    mockUseResource = vitest.spyOn(resourceModule, 'useResource');
  });

  afterEach(() => {
    vitest.restoreAllMocks();
  });

  test('should return credentialsSavingEnabled as true for admin users with admin save enabled', () => {
    mockUsePermission.mockReturnValue(true);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: false,
        adminCredentialsSaveEnabled: true,
        publicCredentialsSaveEnabled: false,
      } as ServerConfigResource,
    });

    const { result } = renderHook(() => useAdministrationSettings());

    expect(result.current.credentialsSavingEnabled).toBe(true);
  });

  test('should return credentialsSavingEnabled as false for non-admin users with public save disabled', () => {
    mockUsePermission.mockReturnValue(false);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: false,
        adminCredentialsSaveEnabled: true,
        publicCredentialsSaveEnabled: false,
      } as ServerConfigResource,
    });

    const { result } = renderHook(() => useAdministrationSettings());

    expect(result.current.credentialsSavingEnabled).toBe(false);
  });

  test('should return credentialsSavingEnabled as true for non-admin users with public save enabled', () => {
    mockUsePermission.mockReturnValue(false);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: false,
        adminCredentialsSaveEnabled: true,
        publicCredentialsSaveEnabled: true,
      } as ServerConfigResource,
    });

    const { result } = renderHook(() => useAdministrationSettings());

    expect(result.current.credentialsSavingEnabled).toBe(true);
  });

  test('should return credentialsSavingEnabled as true in configuration mode', () => {
    mockUsePermission.mockReturnValue(false);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: true,
        adminCredentialsSaveEnabled: false,
        publicCredentialsSaveEnabled: false,
      } as ServerConfigResource,
    });

    const { result } = renderHook(() => useAdministrationSettings());

    expect(result.current.credentialsSavingEnabled).toBe(true);
  });

  test('should return credentialsSavingEnabled as false when admin save is disabled', () => {
    mockUsePermission.mockReturnValue(false);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: false,
        adminCredentialsSaveEnabled: false,
        publicCredentialsSaveEnabled: false,
      } as ServerConfigResource,
    });

    const { result } = renderHook(() => useAdministrationSettings());

    expect(result.current.credentialsSavingEnabled).toBe(false);
  });

  test('should call usePermission with EAdminPermission.admin', () => {
    mockUsePermission.mockReturnValue(false);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: false,
        adminCredentialsSaveEnabled: false,
        publicCredentialsSaveEnabled: false,
      } as ServerConfigResource,
    });

    renderHook(() => useAdministrationSettings());

    expect(mockUsePermission).toHaveBeenCalledWith(EAdminPermission.admin);
  });

  test('should call useResource with ServerConfigResource', () => {
    mockUsePermission.mockReturnValue(false);
    mockUseResource.mockReturnValue({
      resource: {
        configurationMode: false,
        adminCredentialsSaveEnabled: false,
        publicCredentialsSaveEnabled: false,
      } as ServerConfigResource,
    });

    renderHook(() => useAdministrationSettings());

    expect(mockUseResource).toHaveBeenCalledWith(useAdministrationSettings, ServerConfigResource, undefined);
  });
});
