/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable } from 'mobx';
import { observer } from 'mobx-react-lite';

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
  useObservableRef,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { ConnectionInfoResource, type IConnectionInfoParams, type PublicSecretInfo } from '@cloudbeaver/core-connections';
import { useService } from '@cloudbeaver/core-di';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import style from './DatabaseSecretAuthDialog.module.css';

interface Props {
  connectionKey: IConnectionInfoParams;
  secrets: readonly PublicSecretInfo[];
  onLogin?: () => void;
}

export const DatabaseSecretAuthDialog = observer<Props>(function DatabaseSecretAuthDialog({ connectionKey, secrets, onLogin }) {
  const styles = useS(style);
  const translate = useTranslate();
  const connectionInfoResource = useService(ConnectionInfoResource);
  const session = useEffectSession();
  const state = useObservableRef(
    () => ({
      exception: null as Error | null,
      authenticating: false,
    }),
    {
      exception: observable.ref,
      authenticating: observable.ref,
    },
    false,
  );

  async function handleSecretSelect(secretId: string) {
    if (!session?.active || state.authenticating) {
      return;
    }

    try {
      state.authenticating = true;
      await connectionInfoResource.init({
        ...connectionKey,
        selectedSecretId: secretId,
      });

      if (session.active) {
        state.exception = null;
        onLogin?.();
      }
    } catch (exception: any) {
      if (session.active) {
        state.exception = exception;
      }
    } finally {
      state.authenticating = false;
    }
  }

  if (state.authenticating) {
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
          {state.exception ? (
            <ExceptionMessage exception={state.exception} inline />
          ) : (
            <span className={s(styles, { infoMessage: true })}>{translate('plugin_connections_connection_auth_secret_description')}</span>
          )}
        </Group>
      </CommonDialogFooter>
    </>
  );
});
