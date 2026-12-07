/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useTranslate } from '@cloudbeaver/core-blocks';
import { observer } from 'mobx-react-lite';
import type { ReactNode } from 'react';

import { readTransactionInfoLabels, type TransactionInfoLabels } from './useTransactionInfoLabels.js';

interface Props {
  value: number | undefined;
  children: (labels: TransactionInfoLabels) => ReactNode;
}

export const LegacyTransactionInfoLabels = observer(function LegacyTransactionInfoLabels({ value, children }: Props) {
  const translate = useTranslate();

  return children(readTransactionInfoLabels(translate, value));
});
