/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { use } from 'react';

import { Button, useTranslate } from '@cloudbeaver/core-blocks';
import { TreeDataContext, type NodeComponent } from '@cloudbeaver/plugin-navigation-tree';

export const AiScopeMoreNode: NodeComponent = function AiScopeMoreNode({ nodeId }) {
  const translate = useTranslate();
  const data = use(TreeDataContext)!;

  return (
    <Button type="button" size="small" variant="ghost" loader onClick={() => data.load(nodeId, true)}>
      {translate('ui_load_more')}
    </Button>
  );
};
