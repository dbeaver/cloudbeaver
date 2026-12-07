/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Loader, s, useS } from '@cloudbeaver/core-blocks';
import { useDriverCatalogList } from '@cloudbeaver/core-connections';
import { useProjectDirectory } from '@cloudbeaver/core-projects';
import type { AdminConnectionSearchInfo } from '@cloudbeaver/core-sdk';
import { ConnectionFormLoader } from '@cloudbeaver/plugin-connections';

import type { ConnectionSearchService } from './ConnectionSearchService.js';
import { DatabaseList } from './DatabaseList.js';
import style from './SearchDatabase.module.css';

interface ISearchDatabaseProps {
  connectionSearchService: Pick<
    ConnectionSearchService,
    'select' | 'formState' | 'saveConnection' | 'goBack' | 'databases' | 'hosts' | 'disabled' | 'change' | 'search'
  >;
}

export const SearchDatabase: React.FC<ISearchDatabaseProps> = observer(function SearchDatabase({ connectionSearchService }) {
  const styles = useS(style);

  useProjectDirectory();
  useDriverCatalogList();

  function select(database: AdminConnectionSearchInfo) {
    connectionSearchService.select(database);
  }

  if (connectionSearchService.formState) {
    return (
      <Loader className={s(styles, { loader: true })} suspense>
        <ConnectionFormLoader
          formState={connectionSearchService.formState}
          onSave={() => connectionSearchService.saveConnection()}
          onCancel={() => connectionSearchService.goBack()}
        />
      </Loader>
    );
  }

  return (
    <DatabaseList
      databases={connectionSearchService.databases}
      hosts={connectionSearchService.hosts}
      disabled={connectionSearchService.disabled}
      onSelect={select}
      onChange={connectionSearchService.change}
      onSearch={connectionSearchService.search}
    />
  );
});
