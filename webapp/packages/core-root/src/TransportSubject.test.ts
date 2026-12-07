/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { retry, Subject } from 'rxjs';
import * as websocket from 'rxjs/webSocket';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EnvironmentService } from '@cloudbeaver/core-sdk';

import * as polling from './longPolling.js';
import { LongPollingSubject } from './LongPollingSubject.js';
import { TransportSubject } from './TransportSubject.js';

interface ITestEvent {
  id: string;
}

describe('TransportSubject', () => {
  let websocketSubject: Subject<ITestEvent>;
  let pollingSubject: Subject<ITestEvent>;
  let transport: TransportSubject<ITestEvent>;

  beforeEach(() => {
    vi.stubGlobal('_ROOT_URI_', '{ROOT_URI}');
    websocketSubject = new Subject();
    pollingSubject = new Subject();

    // Spy on the existing exports because other suites can cache TransportSubject with isolate: false.
    vi.spyOn(websocket, 'webSocket').mockReturnValue(websocketSubject as never);
    vi.spyOn(polling, 'longPolling').mockReturnValue(pollingSubject as never);

    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    transport?.unsubscribe();
    websocketSubject.unsubscribe();
    pollingSubject.unsubscribe();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('switches to polling when the WebSocket closes cleanly', () => {
    const transport = createTransport();
    const next = vi.fn();
    const complete = vi.fn();

    transport.subscribe({ next, complete });
    websocketSubject.complete();

    const event = { id: 'event' };
    pollingSubject.next(event);

    expect(next).toHaveBeenCalledWith(event);
    expect(complete).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith('WebSocket closed, switching to polling');
  });

  it('keeps switching to polling when the WebSocket errors', () => {
    const transport = createTransport();
    const next = vi.fn();

    transport.subscribe(next);
    websocketSubject.error(new Error('WebSocket failed'));

    const event = { id: 'event' };
    pollingSubject.next(event);

    expect(next).toHaveBeenCalledWith(event);
    expect(console.warn).toHaveBeenCalledWith('WebSocket failed, switching to polling');
  });

  it('sends events through polling after switching transports', () => {
    const transport = createTransport();
    const pollingNext = vi.spyOn(pollingSubject, 'next');

    transport.subscribe();
    websocketSubject.complete();

    const event = { id: 'event' };
    transport.next(event);

    expect(pollingNext).toHaveBeenCalledWith(event);
  });

  it('does not activate polling during explicit teardown', () => {
    const transport = createTransport();

    transport.subscribe();
    transport.unsubscribe();

    expect(pollingSubject.observed).toBe(false);
  });

  it('propagates polling errors instead of switching again', () => {
    const transport = createTransport();
    const error = vi.fn();
    const pollingError = new Error('Polling failed');

    transport.subscribe({ error });
    websocketSubject.complete();
    pollingSubject.error(pollingError);

    expect(error).toHaveBeenCalledWith(pollingError);
  });

  it('receives the server restart event after a failed polling request', async () => {
    const connected = { id: 'cb_session_websocket_connected', applicationRunId: 'initial' };
    const event = { id: 'cb_session_websocket_connected', applicationRunId: 'restarted' };
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ events: [event] })))
      .mockImplementation(() => new Promise(() => {}));

    vi.stubGlobal('fetch', fetch);
    const longPolling = new LongPollingSubject({ url: 'http://localhost/api/events' });
    vi.mocked(polling.longPolling).mockReturnValue(longPolling);

    const transport = createTransport();
    const next = vi.fn();
    const error = vi.fn();
    const subscription = transport.pipe(retry({ count: 1, delay: 1 })).subscribe({ next, error });

    websocketSubject.next(connected);
    websocketSubject.complete();

    try {
      await vi.waitFor(() => {
        expect(next).toHaveBeenCalledWith(event);
      });

      expect(next).toHaveBeenNthCalledWith(1, connected);
      expect(error).not.toHaveBeenCalled();
    } finally {
      subscription.unsubscribe();
      longPolling.unsubscribe();
    }
  });

  function createTransport(): TransportSubject<ITestEvent> {
    transport = new TransportSubject<ITestEvent>({ wsEndpoint: 'ws://localhost/api/ws' } as EnvironmentService);
    return transport;
  }
});
