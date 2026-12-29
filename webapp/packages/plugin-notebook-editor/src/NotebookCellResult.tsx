/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Suspense, useState } from 'react';

import { Loader, s, useS } from '@cloudbeaver/core-blocks';
import { type IDatabaseDataModel, TableViewerLoader } from '@cloudbeaver/plugin-data-viewer';
import type { QueryDataSource } from '@cloudbeaver/plugin-sql-editor';

import style from './NotebookPanel.module.css';

interface Props {
  model: IDatabaseDataModel<QueryDataSource>;
}

export const NotebookCellResult = observer(function NotebookCellResult({ model }: Props) {
  const styles = useS(style);
  const [presentation, setPresentation] = useState<string>();
  const [valuePresentation, setValuePresentation] = useState<string | null>();

  if (model.source.error && !model.source.hasResult(0)) {
    return (
      <div role="alert" className={s(styles, { error: true })}>
        {model.source.error.message}
      </div>
    );
  }

  return (
    <div className={s(styles, { result: true })} aria-busy={model.isLoading()}>
      <Suspense fallback={<Loader />}>
        <TableViewerLoader
          tableId={model.id}
          resultIndex={0}
          presentationId={presentation}
          valuePresentationId={valuePresentation}
          onPresentationChange={setPresentation}
          onValuePresentationChange={setValuePresentation}
          simple
        />
      </Suspense>
    </div>
  );
});
