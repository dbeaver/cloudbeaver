/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { type IUserDataBinding, useSplitUserStateWith } from '@cloudbeaver/core-blocks';

import { type IMainProps, useMainBindings, useMainLayout } from './useMainLayout.js';

interface IBoundMainProps extends IMainProps {
  splitPreferences: IUserDataBinding;
}

export const BoundMain = observer(function BoundMain(props: IBoundMainProps) {
  const bindings = useMainBindings(props);
  const splitMainState = useSplitUserStateWith('main', props.splitPreferences);
  const splitRightState = useSplitUserStateWith('main-right', props.splitPreferences);

  return useMainLayout(bindings, splitMainState, splitRightState, props.rightAreaSlot);
});
