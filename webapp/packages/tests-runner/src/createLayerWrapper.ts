/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, Suspense, type FC, type PropsWithChildren } from 'react';

import { Layer, ServiceProvider, type AnyLayer } from '@cloudbeaver/core-di';

/**
 * Creates a React Testing Library `wrapper` component backed by one or more Layer DI layers.
 * Ideal for `renderHook(..., { wrapper: createLayerWrapper(Layer.mock(...)) })` and `render(...)`.
 */
export function createLayerWrapper(...layers: readonly AnyLayer[]): FC<PropsWithChildren> {
  const layer = layers.length === 1 ? layers[0]! : Layer.wireAll(layers);

  return function LayerWrapper({ children }) {
    return createElement(Suspense, { fallback: null }, createElement(ServiceProvider, { layer }, children));
  };
}
