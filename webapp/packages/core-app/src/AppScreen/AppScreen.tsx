/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { memo, type ReactNode } from 'react';

import { Loader, Placeholder, type PlaceholderContainer } from '@cloudbeaver/core-blocks';

interface Props {
  placeholder: PlaceholderContainer;
  mainSlot: ReactNode;
}

export const AppScreen = memo(function AppScreen({ placeholder, mainSlot }: Props) {
  return (
    <Loader suspense>
      <Placeholder container={placeholder} />
      <Loader suspense>{mainSlot}</Loader>
    </Loader>
  );
});
