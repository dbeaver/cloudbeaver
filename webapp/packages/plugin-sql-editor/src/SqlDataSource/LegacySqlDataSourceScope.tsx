/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PropsWithChildren } from 'react';

import { useService } from '@cloudbeaver/core-di';

import { SqlDataSourceContext } from './SqlDataSourceContext.js';
import { SqlDataSourceService } from './SqlDataSourceService.js';

export function LegacySqlDataSourceScope({ children }: PropsWithChildren): React.JSX.Element {
  const sqlDataSourceService = useService(SqlDataSourceService);

  return <SqlDataSourceContext value={sqlDataSourceService}>{children}</SqlDataSourceContext>;
}
