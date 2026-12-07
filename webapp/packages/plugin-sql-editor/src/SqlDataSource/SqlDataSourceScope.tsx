/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type PropsWithChildren, useContext } from 'react';

import { LegacySqlDataSourceScope } from './LegacySqlDataSourceScope.js';
import { type SqlDataSourceAccess, SqlDataSourceContext } from './SqlDataSourceContext.js';

export function SqlDataSourceScope({ owner, children }: PropsWithChildren<{ owner?: SqlDataSourceAccess }>): React.JSX.Element {
  const inherited = useContext(SqlDataSourceContext);
  const bound = owner ?? inherited;

  return bound ? (
    <SqlDataSourceContext value={bound}>{children}</SqlDataSourceContext>
  ) : (
    <LegacySqlDataSourceScope>{children}</LegacySqlDataSourceScope>
  );
}
