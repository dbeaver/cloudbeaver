/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ComponentProps, useContext } from 'react';

import { TranslationRenderContext } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import { BaseUpdateInstruction } from './BaseUpdateInstruction.js';
import { createBaseUpdateInstruction } from './createBaseUpdateInstruction.js';
import type { InstructionComponent } from './VersionUpdateService.js';

const BoundInstruction = createBaseUpdateInstruction<ComponentProps<InstructionComponent> & { translate: TranslateFn }>(({ translate }) => translate);

export function bindBaseUpdateInstruction(provider: IServiceProvider): InstructionComponent {
  return function ProviderUpdateInstruction(props) {
    const currentProvider = useCurrentServiceProvider();
    const translation = useContext(TranslationRenderContext);

    return currentProvider === provider && translation?.provider === provider ? (
      <BoundInstruction {...props} translate={translation.source.translate} />
    ) : (
      <BaseUpdateInstruction {...props} />
    );
  };
}
