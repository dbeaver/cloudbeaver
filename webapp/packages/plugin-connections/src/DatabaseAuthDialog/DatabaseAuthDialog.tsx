/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { CommonDialogHeader, CommonDialogWrapper, Loader } from '@cloudbeaver/core-blocks';
import { type IConnectionInfoParams, useConnectionExactRead, useConnectionPublicSecrets, useDriverCatalogEntry } from '@cloudbeaver/core-connections';
import type { DialogComponent } from '@cloudbeaver/core-dialogs';

import { DatabaseCredentialsAuthDialog } from './DatabaseCredentialsAuthDialog/DatabaseCredentialsAuthDialog.js';
import { DatabaseSecretAuthDialog } from './DatabaseSecretAuthDialog/DatabaseSecretAuthDialog.js';

interface Payload {
  connection: IConnectionInfoParams;
  networkHandlers: string[];
  resetCredentials?: boolean;
}

export const DatabaseAuthDialog: DialogComponent<Payload> = observer(function DatabaseAuthDialog({ payload, options, rejectDialog, resolveDialog }) {
  const { connection, loading } = useConnectionExactRead(payload.connection);
  const secrets = useConnectionPublicSecrets(connection ? payload.connection : null);
  const { driver } = useDriverCatalogEntry(connection?.driverId);
  const useSharedCredentials = secrets.length > 1;

  let body;

  if (loading && !connection) {
    body = <Loader loader />;
  } else if (useSharedCredentials) {
    body = <DatabaseSecretAuthDialog connectionKey={payload.connection} secrets={secrets} onLogin={resolveDialog} />;
  } else {
    body = (
      <DatabaseCredentialsAuthDialog
        connection={payload.connection}
        networkHandlers={payload.networkHandlers}
        resetCredentials={payload.resetCredentials}
        onLogin={resolveDialog}
      />
    );
  }

  return (
    <CommonDialogWrapper size="large" fixedSize={useSharedCredentials}>
      <CommonDialogHeader
        title="connections_database_authentication"
        subTitle={connection?.name}
        icon={driver?.icon ?? undefined}
        onReject={options?.persistent ? undefined : rejectDialog}
      />
      {body}
    </CommonDialogWrapper>
  );
});
