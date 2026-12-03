/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { mergeConfig } from 'vitest/config';
import { linguiMacros } from '@cloudbeaver/product-base/localization/linguiMacros.js';
import CloudBeaverVitestConfig from '@cloudbeaver/tests-runner/vitest.config';

export default mergeConfig(CloudBeaverVitestConfig, { plugins: [linguiMacros()] });
