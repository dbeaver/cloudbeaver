/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { LocalizationService } from '@cloudbeaver/core-localization';
import type { ProjectInfoResource } from '@cloudbeaver/core-projects';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';

import { connectionDraft } from '../ConnectionFormState.js';
import type { IConnectionFormProps } from '../IConnectionFormState.js';

export type ProjectSharingReader = Pick<ProjectInfoResource, 'isProjectShared'>;
export type ConnectionSelectTranslationSource = Pick<LocalizationService, 'translate' | 'subscribeTranslation'>;

export function useDefaultOptionsSelectTranslation(
  formState: IConnectionFormProps['formState'],
): Readonly<ConnectionSelectTranslationSource> | undefined {
  const session = useEffectSession();
  const draft = connectionDraft(formState);

  return draft.current && (!session || session === draft.access.session) ? draft.service.inputs.localizationService : undefined;
}
