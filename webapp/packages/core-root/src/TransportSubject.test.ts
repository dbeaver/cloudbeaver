/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Subject } from 'rxjs';
import * as websocket from 'rxjs/webSocket';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EnvironmentService } from '@cloudbeaver/core-sdk';

import * as polling from './longPolling.js';
import { ClientEventId, type ISessionEvent, ServerEventId, SessionEventSource, SessionEventTopic } from './SessionEventSource.js';
import type { SessionExpireService } from './SessionExpireService.js';
import { TransportSubject } from './TransportSubject.js';

describe('TransportSubject', () => {
  let websocketSubject: Subject<ISessionEvent>;
  let pollingSubject: Subject<ISessionEvent>;
  let transport: TransportSubject<ISessionEvent>;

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
    vi.useRealTimers();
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

  it('waits for the matching ACK, reuses it, and releases the topic when the operation ends', async () => {
    const send = vi.spyOn(websocketSubject, 'next');
    const topic = createTaskTopic();
    const startTask = vi.fn();
    expect(send).not.toHaveBeenCalled();

    const operation = topic.events$.subscribe();

    try {
      const first = topic.waitUntilReady().then(startTask);
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicSubscribe, '1')));
      websocketSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, 'another-request'));
      await Promise.resolve();
      expect(startTask).not.toHaveBeenCalled();

      websocketSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, '1'));
      await first;
      await topic.waitUntilReady().then(startTask);
      expect(startTask).toHaveBeenCalledTimes(2);
      expect(send.mock.calls.filter(([event]) => event.id === ClientEventId.CbClientTopicSubscribe)).toHaveLength(1);
      expect(send).not.toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicUnsubscribe, '1'));
    } finally {
      operation.unsubscribe();
    }

    expect(send).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicUnsubscribe, '1'));
  });

  it('requires a fresh ACK after switching to long polling', async () => {
    const sentOverWebSocket = vi.spyOn(websocketSubject, 'next');
    const sentOverPolling = vi.spyOn(pollingSubject, 'next');
    const topic = createTaskTopic();
    const operation = topic.events$.subscribe();

    try {
      await vi.waitFor(() => expect(sentOverWebSocket).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicSubscribe, '1')));
      websocketSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, '1'));
      await topic.waitUntilReady();
      websocketSubject.complete();
      await vi.waitFor(() => expect(sentOverPolling).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicSubscribe, '2')));

      const startTask = vi.fn();
      const ready = topic.waitUntilReady().then(startTask);
      pollingSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, '1'));
      await Promise.resolve();
      expect(startTask).not.toHaveBeenCalled();

      pollingSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, '2'));
      await ready;
      expect(startTask).toHaveBeenCalledOnce();
    } finally {
      operation.unsubscribe();
    }
  });

  it('releases before ACK and ignores that ACK when work resumes', async () => {
    const send = vi.spyOn(websocketSubject, 'next');
    const topic = createTaskTopic();
    const first = topic.events$.subscribe();

    try {
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicSubscribe, '1')));
    } finally {
      first.unsubscribe();
    }

    expect(send).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicUnsubscribe, '1'));

    const second = topic.events$.subscribe();

    try {
      await vi.waitFor(() => expect(send).toHaveBeenCalledWith(topicEvent(ClientEventId.CbClientTopicSubscribe, '2')));
      const startTask = vi.fn();
      const ready = topic.waitUntilReady().then(startTask);
      websocketSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, '1'));
      await Promise.resolve();
      expect(startTask).not.toHaveBeenCalled();

      websocketSubject.next(topicEvent(ServerEventId.CbTopicSubscribed, '2'));
      await ready;
      expect(startTask).toHaveBeenCalledOnce();
    } finally {
      second.unsubscribe();
    }
  });

  it('fails without starting a task when no ACK arrives', async () => {
    vi.useFakeTimers();
    const topic = createTaskTopic();
    const operation = topic.events$.subscribe();

    try {
      const startTask = vi.fn();
      const result = expect(topic.waitUntilReady().then(startTask)).rejects.toThrow('did not confirm');
      await vi.advanceTimersByTimeAsync(15_000);
      await result;
      expect(startTask).not.toHaveBeenCalled();
    } finally {
      operation.unsubscribe();
    }
  });

  function createTaskTopic() {
    const source = new SessionEventSource({ expired: false } as SessionExpireService, { wsEndpoint: 'ws://localhost/api/ws' } as EnvironmentService);
    return source.confirmedTopic(SessionEventTopic.CbSessionTask);
  }

  function topicEvent(id: ISessionEvent['id'], requestId: string): ISessionEvent {
    return { id, topicId: SessionEventTopic.CbSessionTask, requestId };
  }

  function createTransport(): TransportSubject<ISessionEvent> {
    transport = new TransportSubject<ISessionEvent>({ wsEndpoint: 'ws://localhost/api/ws' } as EnvironmentService);
    return transport;
  }
});
