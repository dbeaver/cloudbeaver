/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { act, fireEvent, render, screen } from '@testing-library/react';
import { use } from 'react';
import { describe, expect, it, vi } from 'vitest';

import * as localization from '../localization/useTranslate.js';
import { Loader } from './Loader.js';

describe('Loader', () => {
  it('keeps the surrounding page visible when only its table is suspended', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();

    function Content() {
      return <p>{use(promise)}</p>;
    }

    await act(() => {
      render(
        <Loader fallback={<div>Page skeleton</div>} suspense>
          <h1>Users</h1>
          <Loader fallback={<div>Table skeleton</div>} suspense>
            <Content />
          </Loader>
        </Loader>,
      );
    });

    expect(screen.getByRole('heading', { name: 'Users' })).toBeInTheDocument();
    expect(screen.getByText('Table skeleton')).toBeInTheDocument();
    expect(screen.queryByText('Page skeleton')).not.toBeInTheDocument();

    await act(async () => {
      resolve('Loaded content');
      await promise;
    });

    expect(screen.getByText('Loaded content')).toBeInTheDocument();
    expect(screen.queryByText('Table skeleton')).not.toBeInTheDocument();
  });

  it('keeps the default spinner local while a nested fallback is still loading', async () => {
    const content = Promise.withResolvers<string>();
    const nestedFallback = Promise.withResolvers<string>();

    function Content() {
      return <p>{use(content.promise)}</p>;
    }

    function NestedFallback() {
      return <p>{use(nestedFallback.promise)}</p>;
    }

    await act(() => {
      render(
        <Loader fallback={<p>Page skeleton</p>} suspense>
          <Loader fallback={<NestedFallback />} suspense>
            <Content />
          </Loader>
        </Loader>,
      );
    });

    expect(screen.queryByText('Page skeleton')).not.toBeInTheDocument();
    expect(document.querySelector('.dbv-kit-spinner')).toBeVisible();

    await act(async () => {
      nestedFallback.resolve('Table skeleton');
      await nestedFallback.promise;
    });

    expect(screen.getByText('Table skeleton')).toBeInTheDocument();
    expect(document.querySelector('.dbv-kit-spinner')).not.toBeInTheDocument();

    await act(async () => {
      content.resolve('Loaded nested content');
      await content.promise;
    });

    expect(screen.getByText('Loaded nested content')).toBeInTheDocument();
  });

  it('shows the default spinner when the fallback is null', async () => {
    const { promise, resolve } = Promise.withResolvers<string>();

    function Content() {
      return <p>{use(promise)}</p>;
    }

    const { container, rerender } = render(<Loader loading fallback={null} small />);
    expect(container.querySelector('.dbv-kit-spinner')).toBeVisible();

    await act(() => {
      rerender(
        <Loader fallback={null} small suspense>
          <Content />
        </Loader>,
      );
    });

    expect(container.querySelector('.dbv-kit-spinner')).toBeVisible();

    await act(async () => {
      resolve('Loaded content');
      await promise;
    });

    expect(container).toHaveTextContent('Loaded content');
    expect(container.querySelector('.dbv-kit-spinner')).not.toBeInTheDocument();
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

    rerender(
      <Loader loading fallback={<div>Form skeleton</div>}>
        <p>Form fields</p>
      </Loader>,
    );

    expect(screen.getByText('Form skeleton')).toBeVisible();
  });

  it('keeps Cancel next to a custom fallback and respects cancelDisabled', ({ onTestFinished }) => {
    const translate = vi.spyOn(localization, 'useTranslate').mockReturnValue(token => token);
    onTestFinished(() => translate.mockRestore());

    const onCancel = vi.fn();
    const state = { isLoaded: () => false, isLoading: () => true, isError: () => false, load() {}, cancel: vi.fn() };
    const props = { fallback: 'Table skeleton', onCancel, state };
    const { rerender } = render(<Loader {...props} cancelDisabled />);

    expect(screen.getByText('Table skeleton')).toBeVisible();
    expect(screen.getByRole('button')).toBeDisabled();

    rerender(<Loader {...props} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onCancel).toHaveBeenCalledOnce();
    expect(state.cancel).toHaveBeenCalledOnce();
  });

  it('keeps the content and spinner visible for an overlay with a custom fallback', () => {
    const { container } = render(
      <Loader loading overlay small fallback={<div>Overlay skeleton</div>}>
        <p>Visible during refresh</p>
      </Loader>,
    );

    expect(screen.getByText('Visible during refresh')).toBeVisible();
    expect(screen.queryByText('Overlay skeleton')).not.toBeInTheDocument();
    expect(container.querySelector('.dbv-kit-spinner')).toBeVisible();
  });

  it('uses the default spinner without a fallback', () => {
    const { container } = render(<Loader loading small />);
    expect(container.querySelector('.dbv-kit-spinner')).toBeVisible();
  });

  it('keeps loaded content visible while refreshing', () => {
    const state = { isLoaded: () => true, isLoading: () => true, isError: () => false, load() {} };
    render(
      <Loader state={state} fallback="Loading">
        Results
      </Loader>,
    );

    expect(screen.getByText('Results')).toBeVisible();
    expect(screen.queryByText('Loading')).not.toBeInTheDocument();
  });
});
