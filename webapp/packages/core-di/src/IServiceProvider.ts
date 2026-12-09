/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createService, type ServiceType } from './injectable.js';

export interface IServiceProvider {
  getService<T>(service: ServiceType<T>): T;
  getServices<T>(service: ServiceType<T>): T[];
}

export const IServiceProvider = createService<IServiceProvider>('IServiceProvider');
