/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAtomValue } from '@effect/atom-react';
import { Command } from '@dbeaver/ui-kit';
import { CheckboxIndicator } from '@cloudbeaver/core-blocks';
import type { DBObject } from '@cloudbeaver/core-navigation-tree';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { getObjectPropertyDisplayValue } from '@cloudbeaver/core-sdk';

import type { ObjectTableSelection } from '../../useObjectTableSelection.js';

interface Props {
  selection: ObjectTableSelection;
  object: DBObject;
}

export function SelectorFormatter({ selection, object }: Props): React.JSX.Element {
  const id = object.uri;
  const session = useEffectSession();
  const selected = useAtomValue(selection, paths => paths.has(id));
  const property = object.object?.properties?.[0];
  const label = (property && getObjectPropertyDisplayValue(property)) || id;

  function select() {
    if (!session?.active) {
      return;
    }

    session.registry.update(selection, current => {
      const next = new Set(current);

      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });
  }

  return (
    <Command
      className="tw:flex tw:w-full tw:h-full tw:items-center tw:justify-center tw:outline-0!"
      aria-label={label}
      aria-pressed={selected}
      disabled={!session?.active}
      tabIndex={0}
      onClick={select}
    >
      <CheckboxIndicator checked={selected} />
    </Command>
  );
}
