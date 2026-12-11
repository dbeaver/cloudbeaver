/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { Messages } from '@lingui/core';

// Product builds replace this entry with the loader for their compiled catalogs.
// Consumers without a product catalog can still supply translations via addProvider().
export const loadCatalog: (locale: string) => Promise<Messages> = () => Promise.resolve({});
