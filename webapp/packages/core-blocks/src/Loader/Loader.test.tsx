/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { SpinnerSkeletonContext } from '@dbeaver/ui-kit';
import { act, render, screen } from '@testing-library/react';
import { use } from 'react';
import { describe, expect, it } from 'vitest';

import { Loader } from './Loader.js';
import { LoaderFallbackContext } from './LoaderFallbackContext.js';

describe('Loader', () => {
  it('keeps the spinner outside the scoped skeleton presentation', () => {
    render(
      <>
        <div data-testid="default-loader">
          <Loader hideMessage small />
        </div>
        <SpinnerSkeletonContext.Provider value>
          <div data-testid="skeleton-loader">
            <Loader hideMessage small />
          </div>
        </SpinnerSkeletonContext.Provider>
      </>,
    );

    expect(screen.getByTestId('default-loader').querySelector('svg')).toBeInTheDocument();
    expect(screen.getByTestId('skeleton-loader').querySelector('.dbv-kit-spinner__skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('skeleton-loader').querySelector('svg')).not.toBeInTheDocument();
  });

  it('uses the scoped fallback while content is suspended', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();

    function Content() {
      return <p>{use(promise)}</p>;
    }

    await act(() => {
      render(
        <LoaderFallbackContext.Provider value={{ block: <div>Page skeleton</div>, inline: <div>Action skeleton</div> }}>
          <Loader suspense>
            <Content />
          </Loader>
          <Loader suspense inline>
            <Content />
          </Loader>
          <Loader fallback={<div>Table skeleton</div>} suspense>
            <Content />
          </Loader>
        </LoaderFallbackContext.Provider>,
      );
    });

    expect(screen.getByText('Page skeleton')).toBeInTheDocument();
    expect(screen.getByText('Action skeleton')).toBeInTheDocument();
    expect(screen.getByText('Table skeleton')).toBeInTheDocument();

    await act(async () => {
      resolve('Loaded content');
      await promise;
    });

    expect(screen.getAllByText('Loaded content')).toHaveLength(3);
    expect(screen.queryByText('Page skeleton')).not.toBeInTheDocument();
    expect(screen.queryByText('Action skeleton')).not.toBeInTheDocument();
    expect(screen.queryByText('Table skeleton')).not.toBeInTheDocument();
  });

  it('swaps an explicit loading fallback for the loaded content', () => {
    const { rerender } = render(
      <Loader fallback={<div>Form skeleton</div>} loading>
        <p>Form fields</p>
      </Loader>,
    );

    expect(screen.getByText('Form skeleton')).toBeInTheDocument();

    rerender(
      <Loader loading={false} fallback={<div>Form skeleton</div>}>
        <p>Form fields</p>
      </Loader>,
    );

    expect(screen.getByText('Form fields')).toBeInTheDocument();
    expect(screen.queryByText('Form skeleton')).not.toBeInTheDocument();
  });
});
