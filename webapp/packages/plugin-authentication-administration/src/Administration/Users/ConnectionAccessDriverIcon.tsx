/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { StaticImage } from '@cloudbeaver/core-blocks';
import { useDriverCatalogEntry } from '@cloudbeaver/core-connections';
import type { ReactElement } from 'react';

export function ConnectionAccessDriverIcon({ driverId }: { driverId: string }): ReactElement | null {
  const { driver } = useDriverCatalogEntry(driverId);

  return driver?.icon ? <StaticImage className="tw:w-4" icon={driver.icon} /> : null;
}
