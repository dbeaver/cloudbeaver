/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { StaticImage } from '@cloudbeaver/core-blocks';
import { useDriverSnapshot } from '@cloudbeaver/core-connections';
import type { ReactElement } from 'react';

export function DriverIcon({ driverId, className }: { driverId: string; className: string }): ReactElement {
  const driver = useDriverSnapshot(driverId);

  return <StaticImage className={className} icon={driver?.icon ?? undefined} />;
}
