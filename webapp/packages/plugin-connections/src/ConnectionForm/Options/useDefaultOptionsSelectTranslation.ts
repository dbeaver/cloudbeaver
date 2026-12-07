/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { DataContextGetter } from '@cloudbeaver/core-data-context';
import { useCurrentServiceProvider } from '@cloudbeaver/core-di';

import {
  type ConnectionSelectTranslationSource,
  DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING,
  type ProjectSharingReader,
} from '../../PublicConnectionForm/DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';

type BindingValue<T> = T extends DataContextGetter<infer Value> ? Value : never;

interface DefaultOptionsBinding {
  readonly binding: BindingValue<typeof DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING>;
  readonly projectSharingReader: ProjectSharingReader;
}

export function useDefaultOptionsBinding(formState: IConnectionFormProps['formState']): DefaultOptionsBinding | undefined {
  const provider = useCurrentServiceProvider();
  const binding = formState.dataContext.get(DATA_CONTEXT_PUBLIC_CONNECTION_FORM_RENDER_BINDING);

  if (!binding || binding.provider !== provider) {
    return undefined;
  }

  const projectSharingReader = binding.projectSharingReader;

  return projectSharingReader ? { binding, projectSharingReader } : undefined;
}

export function useDefaultOptionsSelectTranslation(
  formState: IConnectionFormProps['formState'],
): Readonly<ConnectionSelectTranslationSource> | undefined {
  return useDefaultOptionsBinding(formState)?.binding.selectLabelTranslation;
}
