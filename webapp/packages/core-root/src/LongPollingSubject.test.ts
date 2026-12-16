/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { retry } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LongPollingSubject } from './LongPollingSubject.js';

describe('LongPollingSubject', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('receives the server restart event after retrying a failed poll', async () => {
    const connected = { id: 'cb_session_websocket_connected', applicationRunId: 'initial' };
    const event = { id: 'cb_session_websocket_connected', applicationRunId: 'restarted' };
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ events: [connected] })))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ events: [event] })))
      .mockImplementation(() => new Promise(() => {}));

    vi.stubGlobal('fetch', fetch);

    const polling = new LongPollingSubject({ url: 'http://localhost/api/events' });
    const next = vi.fn();
    const error = vi.fn();
    const subscription = polling.pipe(retry({ count: 1 })).subscribe({ next, error });

    try {
      await vi.waitFor(() => {
        expect(next).toHaveBeenCalledWith(event);
      });

      expect(next).toHaveBeenNthCalledWith(1, connected);
      expect(error).not.toHaveBeenCalled();
    } finally {
      subscription.unsubscribe();
      polling.unsubscribe();
    }
  });
});
