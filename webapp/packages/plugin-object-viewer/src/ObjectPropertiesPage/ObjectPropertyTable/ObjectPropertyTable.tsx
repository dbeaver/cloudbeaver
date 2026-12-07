/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Button, Loader, s, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';

import styles from './ObjectPropertyTable.module.css';
import { TableLoader } from './Table/TableLoader.js';
import { useObjectListing } from '../useObjectListing.js';

interface ObjectPropertyTableProps {
  objectId: string;
  parentId?: string;
  className?: string;
}

export function ObjectPropertyTable({ objectId, className }: ObjectPropertyTableProps): React.JSX.Element {
  const translate = useTranslate();
  const listing = useObjectListing(objectId);

  return (
    <Loader state={listing.loader}>
      {listing.objects.length === 0 && listing.hasNextPage && <Button onClick={listing.loadMore}>{translate('ui_load_more')}</Button>}
      {listing.objects.length === 0 && !listing.hasNextPage && <TextPlaceholder>{translate('plugin_object_viewer_table_no_items')}</TextPlaceholder>}
      {listing.objects.length > 0 && (
        <div className={s(styles, { box: true }, className)}>
          <TableLoader objects={listing.objects} hasNextPage={listing.hasNextPage} objectId={objectId} loadMore={listing.loadMore} />
        </div>
      )}
    </Loader>
  );
}
