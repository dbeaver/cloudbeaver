/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { StaticImage } from '@cloudbeaver/core-blocks';
import { type ConnectionAddress, useRequiredDriverCatalogList } from '@cloudbeaver/core-connections';
import type { ReactElement } from 'react';

export function GrantedConnectionNameCell({ connection }: { connection: ConnectionAddress }): ReactElement {
  const drivers = useRequiredDriverCatalogList();
  const driver = drivers.find(driver => driver.id === connection.driverId);

  return (
    <div title={connection.name} className="tw:font-medium tw:flex tw:items-center tw:gap-2">
      {driver?.icon && <StaticImage className="tw:w-4" icon={driver.icon} />}
      <span className="tw:truncate">{connection.name}</span>
    </div>
  );
}
