/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * You may obtain a copy of the License at the project root.
 */
import { injectable } from '@wroud/di';
import { useEffect } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';

import { createTestContainer, createTestService, mock, renderInApp, strictMock, testModule } from './__tests__/testing.js';
import { useService } from './useService.js';

abstract class Messages {
  abstract read(): string;
  abstract clear(): void;
}

@injectable(() => [Messages])
class Inbox {
  constructor(readonly messages: Messages) {}
}

test('a local override takes precedence without changing the shared module', () => {
  const defaults = testModule(mock(Messages, { read: () => 'default' }));
  const custom = createTestService(Inbox, defaults, mock(Messages, { read: () => 'custom' }));
  const original = createTestService(Inbox, defaults);

  expect(custom.messages.read()).toBe('custom');
  expect(original.messages.read()).toBe('default');
});

test('strict mocks identify missing members when used', () => {
  const read = vi.fn(() => 'hello');
  const provider = createTestContainer(strictMock(Messages, { read }));
  const messages = provider.getService(Messages);

  expect(messages.read()).toBe('hello');
  expect(read).toHaveBeenCalledOnce();
  expect(() => messages.clear()).toThrow('Messages.clear was not provided in the mock');
});

test('React keeps its provider across rerenders and unmounts before disposal', () => {
  const events: string[] = [];

  @injectable()
  class Session {
    [Symbol.dispose]() {
      events.push('dispose');
    }
  }

  function Status() {
    const session = useService(Session);

    useEffect(
      () => () => {
        events.push('unmount');
      },
      [session],
    );

    return <span>{useService(Messages).read()}</span>;
  }

  onTestFinished(() => {
    expect(events).toEqual(['unmount', 'dispose']);
  });

  const view = renderInApp(<Status />, services => services.addSingleton(Session), mock(Messages, { read: () => 'ready' }));
  view.rerender(<Status />);

  expect(view.container.textContent).toBe('ready');
  expect(events).toEqual([]);
});
