/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { type IUserDataBinding, useSplitUserStateWith } from '@cloudbeaver/core-blocks';

import { type IRightAreaProps, useRightAreaBindings, useRightAreaLayout } from './useRightAreaLayout.js';

interface IBoundRightAreaProps extends Omit<IRightAreaProps, 'className'> {
  splitPreferences: IUserDataBinding;
}

export const BoundRightArea = observer<IBoundRightAreaProps>(function BoundRightArea(props) {
  const bindings = useRightAreaBindings(props);
  const splitState = useSplitUserStateWith('right-area', props.splitPreferences);

  return useRightAreaLayout(bindings, splitState, props);
});
