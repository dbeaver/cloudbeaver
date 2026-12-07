/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useTranslate } from '@cloudbeaver/core-blocks';

import { createBaseUpdateInstruction } from './createBaseUpdateInstruction.js';
import type { InstructionComponent } from './VersionUpdateService.js';

export const BaseUpdateInstruction: InstructionComponent = createBaseUpdateInstruction(useTranslate);
