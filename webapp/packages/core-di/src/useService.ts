/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import type { ServiceType } from './injectable.js';
import { ServicesContext } from './ServicesContext.js';

export function useService<T>(key: ServiceType<T>): T {
  const provider = useContext(ServicesContext);

  if (!provider) {
    throw new Error(`No application service provider for "${key.name}"`);
  }

  return provider.getService(key);
}
