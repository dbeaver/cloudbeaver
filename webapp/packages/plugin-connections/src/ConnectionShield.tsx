/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type PropsWithChildren, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useSessionNotifications, Button, Loader, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';
import { captureConnectionAdmission, type IConnectionInfoParams, useConnectionExactRead } from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { requestDatabaseConnection } from './ConnectionAuthService.js';

export interface IConnectionShieldProps {
  connectionKey: IConnectionInfoParams | null;
}

export function ConnectionShield({ connectionKey, children }: PropsWithChildren<IConnectionShieldProps>): React.ReactNode {
  const translate = useTranslate();
  const session = useEffectSession();
  const notificationService = useSessionNotifications();
  const pending = useRef<object | null>(null);
  const owner = useMemo(
    () => ({ session, projectId: connectionKey?.projectId, connectionId: connectionKey?.connectionId }),
    [session, connectionKey?.projectId, connectionKey?.connectionId],
  );

  const [connecting, setConnecting] = useState<typeof owner | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [owner],
  );

  const { connection, loading, ready } = useConnectionExactRead(connectionKey);
  const isConnectionReady = !loading && ready && connection?.connected;

  async function handleConnect() {
    const request = session?.active && session.registry.get(requestDatabaseConnection);

    if (isConnectionReady || !connection || !connectionKey || !session?.active || !request || pending.current) {
      return;
    }

    const admission = captureConnectionAdmission(session, connectionKey);
    pending.current = admission;
    setConnecting(owner);

    try {
      await request(connectionKey);
    } catch (exception: any) {
      if (pending.current === admission && admission.current()) {
        notificationService.logException(exception);
      }
    } finally {
      if (pending.current === admission) {
        pending.current = null;
        setConnecting(null);
      }
    }
  }

  if (loading) {
    return <Loader message="ui_processing_connecting" />;
  }

  if (!isConnectionReady) {
    return (
      <TextPlaceholder>
        <Button type="button" disabled={connecting === owner || !connection || !session?.active} onClick={handleConnect}>
          {translate('connections_connection_connect')}
        </Button>
      </TextPlaceholder>
    );
  }

  return children;
}
