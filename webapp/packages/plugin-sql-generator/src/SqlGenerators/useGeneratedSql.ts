/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { Task, type ITask } from '@cloudbeaver/core-executor';
import { SessionExpireService } from '@cloudbeaver/core-root';
import type { SqlQueryGeneratorOptions } from '@cloudbeaver/core-sdk';

export interface IGeneratedSqlSource {
  query?: string;
  options?: SqlQueryGeneratorOptions;
  generate(options: SqlQueryGeneratorOptions): Promise<string>;
}

interface IGeneratedSql {
  readonly query: string;
  readonly options: Readonly<SqlQueryGeneratorOptions>;
  readonly error: boolean;
  readonly loading: boolean;
  generate(options?: SqlQueryGeneratorOptions): Promise<void>;
  cancel(): Promise<void>;
}

interface Operation {
  task: ITask<string> | null;
}

export function useGeneratedSql(source: IGeneratedSqlSource): IGeneratedSql {
  const notificationService = useService(NotificationService);
  const sessionExpireService = useService(SessionExpireService);
  const [state, setState] = useState(() => ({
    query: source.query ?? '',
    options: { useFullyQualifiedNames: true, compactSql: false, showFullDdl: false, ...source.options },
    loaded: source.query !== undefined,
    error: false,
    running: false,
    cancelling: false,
    closed: false,
  }));
  const control = useRef({ mounted: false, current: null as Operation | null, cancelling: false, closed: false, started: false });

  useLayoutEffect(() => {
    const owner = control.current;
    owner.mounted = true;

    return () => {
      owner.mounted = false;
    };
  }, []);

  const generate = useCallback(
    async (nextOptions?: SqlQueryGeneratorOptions) => {
      const owner = control.current;

      if (!owner.mounted || owner.current || owner.cancelling || owner.closed) {
        return;
      }

      const operation: Operation = { task: null };
      const previousOptions = state.options;
      const options = { ...previousOptions, ...nextOptions };
      const canPublish = () => owner.mounted && owner.current === operation && !owner.closed;
      owner.current = operation;
      owner.started = true;
      setState(state => ({ ...state, options, error: false, running: true }));

      try {
        const request = source.generate(options);
        operation.task = request instanceof Task ? request : null;
        const query = await request;

        if (canPublish()) {
          setState(state => ({ ...state, query, loaded: true }));
        }
      } catch (error) {
        if (canPublish()) {
          setState(state => ({ ...state, options: previousOptions, error: true }));

          if (!operation.task?.cancelled) {
            notificationService.logException(error instanceof Error ? error : new Error(String(error)), 'app_shared_sql_generators_error_title');
          }
        }
      } finally {
        owner.current = null;

        if (owner.mounted) {
          setState(state => ({ ...state, running: false }));
        }
      }
    },
    [notificationService, source, state.options],
  );

  useEffect(() => {
    if (!state.loaded && !control.current.started && !sessionExpireService.expired) {
      void generate();
    }
  }, [generate, sessionExpireService, state.loaded]);

  async function cancel(): Promise<void> {
    const owner = control.current;

    if (owner.cancelling || owner.closed) {
      return;
    }

    const task = owner.current?.task;
    owner.cancelling = true;

    if (owner.mounted) {
      setState(state => ({ ...state, cancelling: true }));
    }

    try {
      if (task?.executing && task.cancellable) {
        await task.cancel();
      }

      owner.closed = true;
    } finally {
      owner.cancelling = false;

      if (owner.mounted) {
        setState(state => ({ ...state, closed: owner.closed, cancelling: false }));
      }
    }
  }

  return {
    query: state.query,
    options: state.options,
    error: state.error,
    loading: state.running || state.cancelling || (!state.loaded && !state.error && !state.closed),
    generate,
    cancel,
  };
}
