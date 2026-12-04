/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { createElement, type ComponentType, type ReactNode } from 'react';

import { Loader } from '@cloudbeaver/core-blocks';

export function withAdministrationLoading<P extends object>(
  fallback: ReactNode | ((props: P) => ReactNode),
  Component: ComponentType<P>,
): React.FC<P> {
  return function AdministrationLoading(props) {
    const loadingSlot = typeof fallback === 'function' ? fallback(props) : fallback;
    return createElement(Loader, { fallback: loadingSlot, suspense: true }, createElement(Component, props));
  };
}
