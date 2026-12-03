/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
declare module 'virtual:cloudbeaver-catalog' {
  export const loadCatalog: Parameters<import('@cloudbeaver/core-localization').LocalizationService['useProductCatalog']>[0];
}
