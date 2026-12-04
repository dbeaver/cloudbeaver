#!/usr/bin/env node
/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

// Invoke the native CLI explicitly; tools importing `typescript` still use the JS API.
const require = createRequire(import.meta.url);
const manifestUrl = pathToFileURL(require.resolve('@typescript/native/package.json'));
const { bin } = JSON.parse(readFileSync(manifestUrl, 'utf8'));
await import(new URL(bin.tsc, manifestUrl).href);
