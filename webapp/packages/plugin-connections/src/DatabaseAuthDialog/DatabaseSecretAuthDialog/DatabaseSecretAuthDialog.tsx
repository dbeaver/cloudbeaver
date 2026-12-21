/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { Effect } from 'effect';

import {
  CommonDialogBody,
  CommonDialogFooter,
  ExceptionMessage,
  Group,
  ItemList,
  ListItem,
  ListItemName,
  Loader,
  s,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import {
  initializeDatabaseConnection,
  captureConnectionAdmission,
  cachedConnection,
  type IConnectionInfoParams,
  type PublicSecretInfo,
} from '@cloudbeaver/core-connections';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import style from './DatabaseSecretAuthDialog.module.css';

interface Props {
  connectionKey: IConnectionInfoParams;
  secrets: readonly PublicSecretInfo[];
  onLogin?: () => void;
}

export const DatabaseSecretAuthDialog: React.FC<Props> = function DatabaseSecretAuthDialog({ connectionKey, secrets, onLogin }) {
  const styles = useS(style);
  const translate = useTranslate();
  const session = useEffectSession();
  const identity = JSON.stringify([session?.incarnation, connectionKey.projectId, connectionKey.connectionId]);
  const [attempt, setAttempt] = useState<{ identity: string; error?: Error }>();
  const exception = attempt?.identity === identity ? attempt.error : undefined;
  const authenticating = attempt?.identity === identity && !exception;
  const pending = useRef<object | null>(null);
  useLayoutEffect(
    () => () => {
      pending.current = null;
    },
    [session, connectionKey.projectId, connectionKey.connectionId],
  );

  async function handleSecretSelect(secretId: string) {
    if (!session?.active || pending.current) {
      return;
    }

    const owner = captureConnectionAdmission(session, connectionKey);
    pending.current = owner;
    const current = () => pending.current === owner && owner.current();
    setAttempt({ identity });

    try {
      const connection = await Effect.runPromise(initializeDatabaseConnection(session, { ...connectionKey, selectedSecretId: secretId }));

      if (current() && cachedConnection(session, connectionKey) === connection) {
        onLogin?.();
      }
    } catch (error) {
      if (current()) {
        setAttempt({ identity, error: error instanceof Error ? error : new Error(String(error)) });
      }
    } finally {
      if (pending.current === owner) {
        pending.current = null;
        setAttempt(previous => (previous?.error ? previous : undefined));
      }
    }
  }

  if (authenticating) {
    return <Loader loader />;
  }

  return (
    <>
      <CommonDialogBody noBodyPadding>
        <ItemList>
          {secrets.map(secret => (
            <ListItem key={secret.secretId} onClick={() => handleSecretSelect(secret.secretId)}>
              <ListItemName>{secret.displayName}</ListItemName>
            </ListItem>
          ))}
        </ItemList>
      </CommonDialogBody>
      <CommonDialogFooter>
        <Group secondary vertical dense>
          {exception ? (
            <ExceptionMessage exception={exception} inline />
          ) : (
            <span className={s(styles, { infoMessage: true })}>{translate('plugin_connections_connection_auth_secret_description')}</span>
          )}
        </Group>
      </CommonDialogFooter>
    </>
  );
};
