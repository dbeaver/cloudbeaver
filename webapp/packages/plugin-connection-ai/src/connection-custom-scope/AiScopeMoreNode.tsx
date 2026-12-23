/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { use } from 'react';

import { Button, useTranslate } from '@cloudbeaver/core-blocks';
import type { NodeComponent } from '@cloudbeaver/plugin-navigation-tree';

import { AiScopeContext } from './AiScopeContext.js';
import { MORE_PREFIX } from './MORE_PREFIX.js';

export const AiScopeMoreNode: NodeComponent = function AiScopeMoreNode({ nodeId }) {
  const translate = useTranslate();
  const scope = use(AiScopeContext)!;

  return (
    <Button type="button" size="small" variant="ghost" onClick={() => scope.loadMore(nodeId.slice(MORE_PREFIX.length))}>
      {translate('ui_load_more')}
    </Button>
  );
};
