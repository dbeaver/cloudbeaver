/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { Button, Translate } from '@cloudbeaver/core-blocks';

export function AdministrationTableActionsSkeleton({
  createActionToken,
  deleteAction,
}: {
  createActionToken: string;
  deleteAction?: boolean;
}): React.JSX.Element {
  return (
    <>
      {deleteAction && (
        <Button variant="secondary" icon="trash" iconPlacement="start" viewBox="0 0 24 24" disabled>
          <Translate token="ui_delete" />
        </Button>
      )}
      <Button variant="primary" disabled>
        <Translate token={createActionToken} />
      </Button>
    </>
  );
}
