/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { Button, Loader, TextPlaceholder, useTranslate } from '@cloudbeaver/core-blocks';
import type { NavNodeTransformViewComponent } from '@cloudbeaver/plugin-navigation-tree';

import { TableLoader } from '../../ObjectPropertyTable/Table/TableLoader.js';
import { useObjectListing } from '../../useObjectListing.js';
import classes from './VirtualFolderPanel.module.css';
import { VirtualFolderUtils } from './VirtualFolderUtils.js';

export const VirtualFolderPanel: NavNodeTransformViewComponent = observer(function VirtualFolderPanel({ folderId, nodeId }) {
  const translate = useTranslate();
  const nodeType = VirtualFolderUtils.getNodeType(folderId);
  const listing = useObjectListing(nodeId, nodeType);

  return (
    <Loader state={listing.loader}>
      {listing.objects.length === 0 && listing.hasNextPage && <Button onClick={listing.loadMore}>{translate('ui_load_more')}</Button>}
      {listing.objects.length === 0 && !listing.hasNextPage && <TextPlaceholder>{translate('plugin_object_viewer_table_no_items')}</TextPlaceholder>}
      {listing.objects.length > 0 && (
        <div className={classes['tabWrapper']}>
          <TableLoader objects={listing.objects} objectId={nodeId} hasNextPage={listing.hasNextPage} loadMore={listing.loadMore} />
        </div>
      )}
    </Loader>
  );
});
