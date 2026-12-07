/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PropsWithChildren } from 'react';

import { useService } from '@cloudbeaver/core-di';

import { SqlQueryService } from './SqlQueryService.js';
import { SqlQueryServiceContext } from './SqlQueryServiceContext.js';

export function LegacySqlQueryServiceScope({ children }: PropsWithChildren): React.JSX.Element {
  const sqlQueryService = useService(SqlQueryService);

  return <SqlQueryServiceContext value={sqlQueryService}>{children}</SqlQueryServiceContext>;
}
