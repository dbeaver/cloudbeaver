/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { TranslationRenderContext, useSWithTheme } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { TranslateFn } from '@cloudbeaver/core-localization';

import { createDockerUpdateInstructions, DockerUpdateInstructions } from './DockerUpdateInstructions.js';

export function bindDockerUpdateInstructions(provider: IServiceProvider): React.FC {
  function useRootTranslation(): TranslateFn {
    const translation = useContext(TranslationRenderContext);

    if (translation?.provider !== provider) {
      throw new Error('Docker update instruction translation provider does not match its registration');
    }

    return translation.source.translate;
  }

  const BoundInstructions = createDockerUpdateInstructions(useRootTranslation, styles => useSWithTheme(useBoundShellTheme(), styles));

  return function ProviderDockerUpdateInstructions() {
    const currentProvider = useCurrentServiceProvider();
    const translation = useContext(TranslationRenderContext);
    const theme = useBoundShellTheme();

    return currentProvider === provider && translation?.provider === provider && theme ? <BoundInstructions /> : <DockerUpdateInstructions />;
  };
}
