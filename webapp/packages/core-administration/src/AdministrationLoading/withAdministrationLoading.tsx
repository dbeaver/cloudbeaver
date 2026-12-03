/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { type ComponentType, type ReactNode, useContext } from 'react';

import { Loader, LoaderFallbackContext } from '@cloudbeaver/core-blocks';

export function withAdministrationLoading<P extends object>(fallback: ReactNode, Component: ComponentType<P>): React.FC<P> {
  return function AdministrationLoading(props) {
    const fallbacks = useContext(LoaderFallbackContext);

    if (!fallbacks) {
      return <Component {...props} />;
    }

    return (
      <Loader fallback={fallback} suspense>
        <Component {...props} />
      </Loader>
    );
  };
}
