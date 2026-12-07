/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { IElementsTreeFilter } from '../useElementsTree.js';

export const NAVIGATION_TREE_LIMIT = {
  limit: 'nav-tree://limit',
};

export const elementsTreeLimitFilter: IElementsTreeFilter = (tree, _filter, node, children) => {
  const view = tree.getListing(node.uri)?.view;

  return view && (!view.complete || view.failure) ? [...children, NAVIGATION_TREE_LIMIT.limit] : children;
};
