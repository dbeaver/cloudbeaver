/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { PropsWithChildren } from 'react';

import { useService } from '@cloudbeaver/core-di';

import { SqlEditorService } from '../SqlEditorService.js';
import { SqlEditorServiceContext } from './SqlEditorServiceContext.js';

export function LegacySqlEditorServiceScope({ children }: PropsWithChildren): React.JSX.Element {
  const sqlEditorService = useService(SqlEditorService);

  return <SqlEditorServiceContext value={sqlEditorService}>{children}</SqlEditorServiceContext>;
}
