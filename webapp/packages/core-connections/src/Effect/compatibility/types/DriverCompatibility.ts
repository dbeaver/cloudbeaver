/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DatabaseDriverFragment, DriverConfigurationType, IObjectPropertyInfo } from '@cloudbeaver/core-sdk';

export type DriverPropertyCompatibility = IObjectPropertyInfo;

export type DBDriverCompatibility = Omit<
  DatabaseDriverFragment,
  | 'name'
  | 'icon'
  | 'description'
  | 'defaultPort'
  | 'defaultDatabase'
  | 'defaultServer'
  | 'defaultUser'
  | 'sampleURL'
  | 'driverClassName'
  | 'embedded'
  | 'requiresServerName'
  | 'anonymousAccess'
  | 'custom'
  | 'promotedScore'
  | 'applicableNetworkHandlers'
  | 'configurationTypes'
  | 'mainProperties'
  | 'providerProperties'
  | 'driverProperties'
  | 'driverParameters'
> & {
  name?: string | null;
  icon?: string | null;
  description?: string | null;
  defaultPort?: string | null;
  defaultDatabase?: string | null;
  defaultServer?: string | null;
  defaultUser?: string | null;
  sampleURL?: string | null;
  driverClassName?: string | null;
  embedded?: boolean | null;
  requiresServerName?: boolean | null;
  anonymousAccess?: boolean | null;
  custom?: boolean | null;
  promotedScore?: number | null;
  applicableNetworkHandlers: (string | null)[];
  configurationTypes: (DriverConfigurationType | null)[];
  mainProperties?: DriverPropertyCompatibility[];
  providerProperties?: DriverPropertyCompatibility[];
  driverProperties?: DriverPropertyCompatibility[];
  driverParameters?: unknown;
};
