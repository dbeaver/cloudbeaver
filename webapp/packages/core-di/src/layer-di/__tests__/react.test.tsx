/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  Bootstrap,
  DIError,
  Layer,
  ServiceProvider,
  createMultiService,
  createService,
  createServiceHooks,
  startContainer,
  useContainer,
  useLifecycle,
  useOptionalService,
  useService,
  useServices,
  type LayerOut,
} from '../index.js';

afterEach(() => {
  cleanup();
});

interface Logger {
  log(msg: string): void;
}

const Logger = createService<Logger>('Logger');
const Prefix = createService<string>('Prefix');
const MenuItems = createMultiService<string>('MenuItems');

class GreetingService {
  constructor(
    private readonly prefix: string,
    private readonly logger: Logger,
  ) {}

  greet(name: string): string {
    const msg = `${this.prefix}, ${name}!`;
    this.logger.log(msg);

    return msg;
  }
}

const AppLayer = Layer.wire(
  Layer.fromClass(GreetingService, [Prefix, Logger] as const),
  Layer.succeed(Prefix, 'Hello'),
  Layer.succeed(Logger, { log: () => {} }),
  Layer.contribute(MenuItems, 'home'),
  Layer.contribute(MenuItems, 'sql'),
);

function GreetingView({ name }: { name: string }) {
  const greetingService = useService(GreetingService);
  const items = useServices(MenuItems);

  return (
    <div>
      <span data-testid="msg">{greetingService.greet(name)}</span>
      <span data-testid="items">{items.join(',')}</span>
    </div>
  );
}

describe('Layer DI React adapter', () => {
  it('resolves services and multi-services via useService / useServices and supports Layer.mock()', () => {
    render(
      <ServiceProvider layer={AppLayer}>
        <GreetingView name="CloudBeaver" />
      </ServiceProvider>,
    );

    expect(screen.getByTestId('msg').textContent).toBe('Hello, CloudBeaver!');
    expect(screen.getByTestId('items').textContent).toBe('home,sql');

    cleanup();

    render(
      <ServiceProvider layer={Layer.mock(GreetingService, { greet: n => `Mock:${n}` })}>
        <GreetingView name="Test" />
      </ServiceProvider>,
    );

    expect(screen.getByTestId('msg').textContent).toBe('Mock:Test');
    expect(screen.getByTestId('items').textContent).toBe('');
  });

  it('supports nested <ServiceProvider> overrides and isolated providers', () => {
    const FeatureFlag = createService<boolean>('FeatureFlag');

    function Subtree() {
      const greetingService = useService(GreetingService);
      const items = useServices(MenuItems);
      const flag = useOptionalService(FeatureFlag);

      return (
        <div>
          <span data-testid="sub-msg">{greetingService.greet('Nested')}</span>
          <span data-testid="sub-items">{items.join(',')}</span>
          <span data-testid="sub-flag">{String(flag ?? false)}</span>
        </div>
      );
    }

    const NestedLayer = Layer.mergeAll(
      Layer.fromClass(GreetingService, [Prefix, Logger] as const).provide(Layer.succeed(Prefix, 'Hi')),
      Layer.contribute(MenuItems, 'admin'),
      Layer.succeed(FeatureFlag, true),
    );

    render(
      <ServiceProvider layer={AppLayer}>
        <ServiceProvider layer={NestedLayer}>
          <Subtree />
        </ServiceProvider>
      </ServiceProvider>,
    );

    expect(screen.getByTestId('sub-msg').textContent).toBe('Hi, Nested!');
    expect(screen.getByTestId('sub-items').textContent).toBe('home,sql,admin');
    expect(screen.getByTestId('sub-flag').textContent).toBe('true');

    cleanup();

    function IsolatedReader() {
      return <span data-testid="iso">{useOptionalService(Prefix) ?? 'none'}</span>;
    }

    render(
      <ServiceProvider layer={AppLayer}>
        <ServiceProvider layer={Layer.empty} isolated>
          <IsolatedReader />
        </ServiceProvider>
      </ServiceProvider>,
    );

    expect(screen.getByTestId('iso').textContent).toBe('none');
  });

  it('supports autoStart with fallback, useLifecycle(), StrictMode, errorFallback retry, and unmount disposal', async () => {
    let shouldFail = true;
    const disposed = vi.fn();

    class AsyncBootstrap extends Bootstrap {
      value = 'pending';

      override async load(): Promise<void> {
        await Promise.resolve();

        if (shouldFail) {
          throw new Error('Boot error');
        }

        this.value = 'Ready!';
      }

      override dispose(): void {
        disposed();
        super.dispose();
      }
    }

    const BootLayer = Layer.fromClass(AsyncBootstrap);

    function Splash() {
      const { status } = useLifecycle();
      return <div data-testid="splash">{status}</div>;
    }

    function ReadyView() {
      const svc = useService(AsyncBootstrap);
      const { isReady } = useLifecycle();

      return (
        <div data-testid="ready">
          {svc.value}:{String(isReady)}
        </div>
      );
    }

    const { unmount } = render(
      <StrictMode>
        <ServiceProvider
          layer={BootLayer}
          fallback={<Splash />}
          errorFallback={(err, retry) => (
            <div>
              <span data-testid="err">{err instanceof Error ? err.message : String(err)}</span>
              <button type="button" onClick={retry}>
                Retry
              </button>
            </div>
          )}
          autoStart
        >
          <ReadyView />
        </ServiceProvider>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('err').textContent).toBe('Boot error');
    });

    shouldFail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByTestId('ready').textContent).toBe('Ready!:true');
    });

    unmount();
    expect(disposed).toHaveBeenCalled();
  });

  it('re-renders consumers with fresh instances when external container.restart() is called', async () => {
    let seq = 0;

    class SessionBootstrap extends Bootstrap {
      readonly id = ++seq;
    }

    const container = await startContainer(Layer.fromClass(SessionBootstrap));

    function SessionBadge() {
      const session = useService(SessionBootstrap);
      const { generation } = useLifecycle();

      return (
        <span data-testid="session">
          id={session.id},gen={generation}
        </span>
      );
    }

    const { unmount } = render(
      <ServiceProvider container={container}>
        <SessionBadge />
      </ServiceProvider>,
    );

    expect(screen.getByTestId('session').textContent).toBe('id=1,gen=0');

    await act(async () => {
      await container.restart();
    });

    expect(screen.getByTestId('session').textContent).toBe('id=2,gen=1');

    // External container is NOT disposed on unmount
    unmount();
    expect(container.isDisposed).toBe(false);
    await container.disposeAsync();
  });

  it('throws DIError outside ServiceProvider and supports createServiceHooks()', () => {
    const typed = createServiceHooks<LayerOut<typeof AppLayer>>();

    function TypedView() {
      const greetingService = typed.useService(GreetingService);
      const c = typed.useContainer();
      const [count, setCount] = useState(0);

      return (
        <button type="button" onClick={() => setCount(n => n + 1)}>
          {greetingService.greet(String(count))}:{String(c.has(Logger))}
        </button>
      );
    }

    render(
      <ServiceProvider layer={AppLayer}>
        <TypedView />
      </ServiceProvider>,
    );

    expect(screen.getByRole('button').textContent).toBe('Hello, 0!:true');

    function Outside() {
      useContainer();
      return null;
    }

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      expect(() => render(<Outside />)).toThrow(DIError);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
