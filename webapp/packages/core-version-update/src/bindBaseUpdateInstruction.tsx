/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ComponentProps } from 'react';

import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import { createBaseUpdateInstruction } from './createBaseUpdateInstruction.js';
import type { InstructionComponent } from './VersionUpdateService.js';

const BoundInstruction = createBaseUpdateInstruction<ComponentProps<InstructionComponent> & { translate: TranslateFn }>(({ translate }) => translate);

export function bindBaseUpdateInstruction({
  application,
  localization,
}: Pick<ProductSession['Service'], 'application' | 'localization'>): InstructionComponent {
  return function ScopedUpdateInstruction(props) {
    return useEffectApplicationSessionOwner() === application ? <BoundInstruction {...props} translate={localization.translate} /> : null;
  };
}
