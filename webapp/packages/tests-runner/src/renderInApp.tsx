/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, queries, type Queries, render, type RenderOptions, type RenderResult } from '@testing-library/react';
import { Suspense } from 'react';

import { Layer, ServiceProvider, type AnyLayer, type Container } from '@cloudbeaver/core-di';

import { userEvent, type UserEvent } from '@testing-library/user-event';

import type { IApplication } from './createApp.js';
import { createLayerWrapper } from './createLayerWrapper.js';

function resetDocument() {
  document.body.innerHTML = '';
  document.body.className = '';
  cleanup();
}

function ContainerWrapper(container: Container<any>): React.FC<React.PropsWithChildren> {
  return ({ children }) => (
    <Suspense fallback={null}>
      <ServiceProvider container={container}>{children}</ServiceProvider>
    </Suspense>
  );
}

type App<
  Q extends Queries = typeof queries,
  ContainerEl extends Element | DocumentFragment = HTMLElement,
  BaseElement extends Element | DocumentFragment = ContainerEl,
> = RenderResult<Q, ContainerEl, BaseElement> & { user: ReturnType<UserEvent['setup']> };

// TODO move it to the common-react/@dbeaver/react-tests packages
export function renderInApp<
  Q extends Queries = typeof queries,
  ContainerEl extends Element | DocumentFragment = HTMLElement,
  BaseElement extends Element | DocumentFragment = ContainerEl,
>(
  ui: React.ReactElement,
  options: Omit<RenderOptions<Q, ContainerEl, BaseElement>, 'queries' | 'wrapper'> = {},
  appOrLayer?: IApplication | AnyLayer,
): App<Q, ContainerEl, BaseElement> {
  resetDocument();
  const user = userEvent.setup();

  if (!appOrLayer) {
    return {
      ...render(ui, options),
      user,
    } as App<Q, ContainerEl, BaseElement>;
  }

  const wrapper = appOrLayer instanceof Layer ? createLayerWrapper(appOrLayer) : ContainerWrapper(appOrLayer.container);

  return {
    ...render(ui, { wrapper, ...options }),
    user,
  } as App<Q, ContainerEl, BaseElement>;
}
