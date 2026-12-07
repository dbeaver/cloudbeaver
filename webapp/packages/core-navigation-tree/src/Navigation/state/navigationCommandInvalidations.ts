/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { NavigationCommandImpact } from '../domain/NavigationCommandImpact.js';
import type { NavigationInvalidation } from './createNavigationState.js';

export function navigationCommandInvalidations(impact: NavigationCommandImpact): readonly NavigationInvalidation[] {
  switch (impact._tag) {
    case 'Refreshed':
      return impact.breadth === 'Node' ? [{ _tag: 'Parent', parent: impact.node }] : [{ _tag: 'Subtree', node: impact.node }];
    case 'FolderFilterSet':
      return [{ _tag: 'Subtree', node: impact.node }];
    case 'Renamed':
      return [
        { _tag: impact.newUri === impact.subject.node.uri ? 'Subtree' : 'Remove', node: impact.subject.node },
        ...(impact.subject.parent ? [{ _tag: 'Parent' as const, parent: impact.subject.parent }] : []),
      ];
    case 'Moved':
      return [
        ...impact.subjects.flatMap(subject => [
          { _tag: 'Subtree' as const, node: subject.node },
          ...(subject.parent ? [{ _tag: 'Parent' as const, parent: subject.parent }] : []),
        ]),
        { _tag: 'Parent', parent: impact.target },
      ];
    case 'Deleted':
      return [
        { _tag: 'Remove', node: impact.subject.node },
        ...(impact.subject.parent ? [{ _tag: 'Parent' as const, parent: impact.subject.parent }] : []),
      ];
    case 'Reconcile':
      return [
        ...impact.nodes.map(node => ({ _tag: 'Subtree' as const, node })),
        ...impact.parents.map(parent => ({ _tag: 'Parent' as const, parent })),
        ...(impact.target ? [{ _tag: 'Parent' as const, parent: impact.target }] : []),
      ];
  }
}
