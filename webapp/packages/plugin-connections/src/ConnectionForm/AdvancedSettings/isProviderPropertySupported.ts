/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { DriverConfigurationType } from '@cloudbeaver/core-sdk';
import type { DriverPropertyInfo } from '@cloudbeaver/core-connections';

export function isProviderPropertySupported(property: DriverPropertyInfo, configurationType: DriverConfigurationType): boolean {
  return property.supportedConfigurationTypes?.includes(configurationType) === true;
}
