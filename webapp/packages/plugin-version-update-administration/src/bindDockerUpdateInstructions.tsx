/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { useSWithTheme } from '@cloudbeaver/core-blocks';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { createDockerUpdateInstructions, DockerUpdateInstructions } from './DockerUpdateInstructions.js';

export function bindDockerUpdateInstructions({
  application,
  localization,
}: Pick<ProductSession['Service'], 'application' | 'localization'>): React.FC {
  const BoundInstructions = createDockerUpdateInstructions(
    () => localization.translate,
    styles => useSWithTheme(useBoundShellTheme(), styles),
  );

  return function ScopedDockerUpdateInstructions() {
    const owner = useEffectApplicationSessionOwner();
    const theme = useBoundShellTheme();

    if (owner !== application) {
      return null;
    }

    return theme ? <BoundInstructions /> : <DockerUpdateInstructions />;
  };
}
