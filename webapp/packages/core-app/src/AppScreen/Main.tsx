/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useSplitUserState } from '@cloudbeaver/core-blocks';

import { type IMainProps, useMainBindings, useMainLayout } from './useMainLayout.js';

export const Main = observer(function Main(props: IMainProps) {
  const bindings = useMainBindings(props);
  const splitMainState = useSplitUserState('main');
  const splitRightState = useSplitUserState('main-right');

  return useMainLayout(bindings, splitMainState, splitRightState, props.rightAreaSlot);
});
