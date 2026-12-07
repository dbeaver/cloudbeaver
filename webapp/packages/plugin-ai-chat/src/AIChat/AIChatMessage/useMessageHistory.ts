/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { ErrorContext } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { AiMessage } from '@cloudbeaver/core-sdk';
import { LoadingError } from '@cloudbeaver/core-utils';
import { reaction } from 'mobx';
import { useContext, useEffect, useLayoutEffect } from 'react';

import { AIChatMessagesResource } from './AIChatMessagesResource.js';

export function useMessageHistory(conversationId: string | null): { messages: AiMessage[]; loading: boolean } {
  const aiChatMessagesResource = useService(AIChatMessagesResource);
  const errorContext = useContext(ErrorContext);
  const history = conversationId === null ? undefined : aiChatMessagesResource.history(conversationId);
  const epoch = history?.epoch;
  const messages = history?.messages ?? [];
  const snapshot = history?.snapshot;
  const loading = !!snapshot && messages.length === 0 && snapshot.members === undefined && snapshot.failure === undefined;

  useLayoutEffect(() => {
    if (!history || conversationId === null || history.epoch !== epoch) {
      return;
    }

    const lease = aiChatMessagesResource.retainHistory(conversationId, history);

    if (!lease) {
      return;
    }

    const dispose = reaction(
      () => history.snapshot,
      snapshot => {
        if (!lease.current()) {
          return;
        }

        if (snapshot.failure !== undefined) {
          errorContext?.catch(
            new LoadingError(
              () => {
                if (lease.current() && history.snapshot === snapshot) {
                  history.invalidate();
                }
              },
              undefined,
              { cause: snapshot.failure },
            ),
          );
        } else if (!snapshot.fresh) {
          void lease.load().catch(() => undefined);
        }
      },
      { fireImmediately: true },
    );

    return () => {
      dispose();
      lease.release();
    };
  }, [aiChatMessagesResource, conversationId, epoch, errorContext, history]);

  useEffect(() => {
    if (!loading && history && conversationId !== null && history.epoch === epoch) {
      return aiChatMessagesResource.retainStream(conversationId, history);
    }

    return undefined;
  }, [aiChatMessagesResource, conversationId, epoch, history, loading]);

  return { messages, loading };
}
