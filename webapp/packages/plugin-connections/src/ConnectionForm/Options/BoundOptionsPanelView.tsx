/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useAutoLoadWith } from '@cloudbeaver/core-blocks';

import { createOptionsPanelView, type IOptionsPanelViewProps } from './OptionsPanelView.js';

interface IBoundOptionsPanelViewProps extends IOptionsPanelViewProps {
  readonly expiry: Parameters<typeof useAutoLoadWith>[0];
}

export const BoundOptionsPanelView = createOptionsPanelView<IBoundOptionsPanelViewProps>(function useBoundLoadOptions({ expiry }, component, part) {
  useAutoLoadWith(expiry, component, part);
});
