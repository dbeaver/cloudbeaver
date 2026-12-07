/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useSplitUserState } from '@cloudbeaver/core-blocks';

import { type IRightAreaProps, useRightAreaBindings, useRightAreaLayout } from './useRightAreaLayout.js';

export const RightArea = observer<IRightAreaProps>(function RightArea(props) {
  const bindings = useRightAreaBindings(props);
  const splitState = useSplitUserState('right-area');

  return useRightAreaLayout(bindings, splitState, props);
});
