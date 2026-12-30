/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { describe, expect, it, vi } from 'vitest';

import { TopicSubscriptions } from './TopicSubscriptions.js';

describe('TopicSubscriptions', () => {
  it('waits for the subscription response before submitting a prompt', async () => {
    let acknowledge!: () => void;
    const response = new Promise<void>(resolve => {
      acknowledge = resolve;
    });

    const send = vi.fn(() => response);
    const submit = vi.fn();
    const topics = new TopicSubscriptions(send);

    const subscription = topics.subscribe('ai');
    const prompt = topics.subscribe('ai').then(submit);

    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    expect(submit).not.toHaveBeenCalled();

    acknowledge();
    await Promise.all([subscription, prompt]);
    expect(submit).toHaveBeenCalledOnce();
  });

  it('orders a rapid unsubscribe and resubscribe without blocking other topics', async () => {
    let acknowledge!: () => void;
    const response = new Promise<void>(resolve => {
      acknowledge = resolve;
    });

    const send = vi.fn(async (_topic: string, subscribe: boolean) => {
      if (!subscribe) {
        await response;
      }
    });

    const topics = new TopicSubscriptions(send);

    await topics.subscribe('ai');
    const unsubscribe = topics.unsubscribe('ai');
    const resubscribe = topics.subscribe('ai');
    await topics.subscribe('session');

    expect(send).toHaveBeenCalledWith('session', true);
    expect(send.mock.calls.filter(([topic]) => topic === 'ai')).toEqual([
      ['ai', true],
      ['ai', false],
    ]);

    acknowledge();
    await Promise.all([unsubscribe, resubscribe]);
    expect(send).toHaveBeenLastCalledWith('ai', true);
    expect(send).toHaveBeenCalledTimes(4);
  });

  it('propagates a failed subscription and allows the next attempt to retry', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('Request failed')).mockResolvedValue(undefined);
    const topics = new TopicSubscriptions(send);

    await expect(topics.subscribe('ai')).rejects.toThrow('Request failed');
    await topics.subscribe('ai');
    expect(send).toHaveBeenCalledTimes(2);
  });
});
