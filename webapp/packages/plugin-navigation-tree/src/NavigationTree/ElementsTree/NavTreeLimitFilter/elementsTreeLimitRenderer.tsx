/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useContext } from 'react';

import { Button, useTranslate } from '@cloudbeaver/core-blocks';
import { ElementsTreeContext } from '../ElementsTreeContext.js';

import type { NavigationNodeRendererComponent } from '../NavigationNodeComponent.js';
import type { IElementsTreeCustomRenderer } from '../useElementsTree.js';
import { NAVIGATION_TREE_LIMIT } from './elementsTreeLimitFilter.js';

const NavTreeLimitMessage: NavigationNodeRendererComponent = observer(function NavTreeLimitMessage({ path }) {
  const translate = useTranslate();
  const context = useContext(ElementsTreeContext);
  const parent = path.at(-1) ?? context?.tree.root;
  const branch = parent ? context?.tree.getListing(parent) : undefined;

  if (!branch) {
    return null;
  }

  return (
    <div className="tw:px-6 tw:py-1">
      <Button
        title={translate('app_navigationTree_limited', undefined, { limit: branch.limit })}
        size="small"
        variant="ghost"
        loader
        onClick={() => branch.loadMore().then(() => undefined)}
      >
        {translate('ui_load_more')}
      </Button>
    </div>
  );
});

export const elementsTreeLimitRenderer: IElementsTreeCustomRenderer = {
  matches: nodeId => nodeId === NAVIGATION_TREE_LIMIT.limit,
  Component: NavTreeLimitMessage,
};
