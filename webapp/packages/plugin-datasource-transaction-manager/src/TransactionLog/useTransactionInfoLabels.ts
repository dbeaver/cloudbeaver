/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { TranslationRenderContext } from '@cloudbeaver/core-blocks';
import { useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { TranslateFn } from '@cloudbeaver/core-localization';
import { useContext, useMemo, useSyncExternalStore } from 'react';

export type TransactionInfoLabels = {
  readonly title: string;
  readonly count: string | number | undefined;
};

const subscribeEmpty = () => () => {};
const readEmpty = () => undefined;

export function readTransactionInfoLabels(translate: TranslateFn, value: number | undefined): TransactionInfoLabels {
  const count = value === 0 ? translate('plugin_datasource_transaction_manager_logs_counter_none') : value;
  let title: string = translate('plugin_datasource_transaction_manager_logs_tooltip');

  if (value) {
    title = `${title}\n${translate('plugin_datasource_transaction_manager_logs_tooltip_count', undefined, { count })}`;
  }

  return { title, count };
}

export function useTransactionInfoLabels(value: number | undefined): TransactionInfoLabels | undefined {
  const binding = useContext(TranslationRenderContext);
  const provider = useCurrentServiceProvider();
  const source = binding && binding.provider === provider ? binding.source : undefined;
  const getSnapshot = useMemo(() => {
    if (!source) {
      return readEmpty;
    }

    let previous: TransactionInfoLabels | undefined;

    return () => {
      const next = readTransactionInfoLabels(source.translate, value);

      if (!previous || previous.title !== next.title || !Object.is(previous.count, next.count)) {
        previous = next;
      }

      return previous;
    };
  }, [source, value]);

  return useSyncExternalStore(source?.subscribeTranslation ?? subscribeEmpty, getSnapshot, getSnapshot);
}
