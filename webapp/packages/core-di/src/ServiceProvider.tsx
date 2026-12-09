/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ReactNode } from 'react';

import type { IServiceProvider } from './IServiceProvider.js';
import { ServicesContext } from './ServicesContext.js';

export function ServiceProvider({ provider, children }: { provider: IServiceProvider | null; children?: ReactNode }): React.JSX.Element {
  return <ServicesContext value={provider}>{children}</ServicesContext>;
}
