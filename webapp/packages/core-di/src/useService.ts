/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { ServiceProviderContext } from '@wroud/di-react/ServiceProviderContext.js';
import { useContext } from 'react';

import type { IServiceProvider } from './IServiceProvider.js';

export { useService } from '@wroud/di-react';

export function useCurrentServiceProvider(): IServiceProvider | null {
  return useContext(ServiceProviderContext);
}
