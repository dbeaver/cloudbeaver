/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Container, s, useS } from '@cloudbeaver/core-blocks';
import type { ICustomMenuItemComponent } from '@cloudbeaver/core-view';

import { LegacyTransactionInfoLabels } from './LegacyTransactionInfoLabels.js';
import classes from './TransactionInfoAction.module.css';
import { type IActiveTransactionSource, useActiveTransaction } from './useActiveTransaction.js';
import { useTransactionLogCount } from './useTransactionLogCount.js';
import { type TransactionInfoLabels, useTransactionInfoLabels } from './useTransactionInfoLabels.js';

export function bindTransactionInfoAction(source: IActiveTransactionSource): ICustomMenuItemComponent {
  return observer<Parameters<ICustomMenuItemComponent>[0]>(function TransactionInfoAction(props) {
    const styles = useS(classes);
    const transaction = useActiveTransaction(source);
    const value = useTransactionLogCount(transaction);
    const labels = useTransactionInfoLabels(value);

    function render({ title, count }: TransactionInfoLabels) {
      return (
        <Container
          className={s(styles, { container: true })}
          title={title}
          keepSize
          noGrow
          center
          onClick={() => props.item.events?.onSelect?.(props.context)}
        >
          <span className={s(styles, { count: true })}>{count}</span>
        </Container>
      );
    }

    return labels ? render(labels) : <LegacyTransactionInfoLabels value={value}>{render}</LegacyTransactionInfoLabels>;
  });
}
