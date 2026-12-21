/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useLayoutEffect, useRef } from 'react';
import { observable, reaction, toJS } from 'mobx';

import { useObservableRef } from '@cloudbeaver/core-blocks';
import { connectionDraft } from '../ConnectionFormState.js';
import { type ConnectionConfigInput, type IObjectPropertyInfo } from '@cloudbeaver/core-sdk';
import { type ILoadableState } from '@cloudbeaver/core-utils';
import { type IFormState } from '@cloudbeaver/core-ui';

import type { IConnectionFormState } from '../IConnectionFormState.js';

interface IPayload {
  formState: IFormState<IConnectionFormState>;
  config: ConnectionConfigInput;
  selected: boolean;
}

interface IState extends ILoadableState {
  properties: IObjectPropertyInfo[] | null;
  exception: Error | null;
  promise: Promise<IObjectPropertyInfo[]> | null;
  payload: IPayload;
  load: () => Promise<void>;
  reset: () => void;
}

export function useDriverProperties(payload: IPayload): IState {
  const request = useRef<AbortController | null>(null);
  const state = useObservableRef<IState>(
    () => ({
      properties: null,
      exception: null,
      promise: null,
      isLoaded() {
        return this.properties !== null;
      },
      isError() {
        return this.exception !== null;
      },
      isLoading() {
        return this.promise !== null;
      },
      async load() {
        const { formState, config } = this.payload;
        const draft = connectionDraft(formState);

        if (!draft.current || request.current) {
          return;
        }

        const controller = new AbortController();
        request.current = controller;
        const current = () =>
          draft.current && request.current === controller && this.payload.formState === formState && this.payload.config === config;

        try {
          this.exception = null;

          // Preparation runs formatting first, then updates the config with defaults.
          // We need to guarantee that the config is the same as the one sent to the test connection function;
          // otherwise, the backend will return only partial data.
          this.promise = formState.prepareTask.execute(formState).then(() => (current() ? draft.readDriverDefaults(config, controller.signal) : []));
          const properties = await this.promise;

          if (current()) {
            this.properties = properties;
          }
        } catch (exception) {
          if (current()) {
            this.exception = exception instanceof Error ? exception : new Error(String(exception));
          }
        } finally {
          if (request.current === controller) {
            request.current = null;
            this.promise = null;
          }
        }
      },
      reset() {
        request.current?.abort();
        request.current = null;
        this.promise = null;
        this.exception = null;
        this.properties = null;
      },
    }),
    {
      properties: observable.ref,
      promise: observable.ref,
      exception: observable.ref,
      payload: observable.ref,
    },
    { payload },
  );

  useLayoutEffect(() => () => state.reset(), [payload.formState, payload.config, state]);
  useLayoutEffect(() => {
    const disposer = reaction(
      () => {
        const state = payload.config;

        return {
          driverId: state.driverId,
          authModelId: state.authModelId,
          host: state.host,
          mainPropertyValues: toJS(state.mainPropertyValues),
          credentials: toJS(state.credentials),
        };
      },
      () => {
        if (!payload.selected || request.current) {
          state.reset();
        }
      },
    );

    return () => disposer();
  }, [payload.config, payload.selected, state]);

  return state;
}
