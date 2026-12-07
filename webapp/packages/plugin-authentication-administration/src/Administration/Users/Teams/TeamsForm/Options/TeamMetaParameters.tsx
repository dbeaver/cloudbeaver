/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useEffect } from 'react';

import { readTeamMetaParameters, type TeamMetaParameter, teamMetaParametersSnapshot } from '@cloudbeaver/core-authentication';
import { Group, GroupTitle, ObjectPropertyInfoForm, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { LocalizationService } from '@cloudbeaver/core-localization';
import { SessionExpireService, SessionResource } from '@cloudbeaver/core-root';
import { useEffectSession } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { LoadingError } from '@cloudbeaver/core-utils';
import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';

import type { ITeamOptionsState } from './ITeamOptionsState.js';

interface IProps {
  state: ITeamOptionsState;
  disabled: boolean;
}

export const TeamMetaParameters = observer<IProps>(function TeamMetaParameters({ state, disabled }) {
  const translate = useTranslate();
  const parameters = useTeamMetaParameters();

  if (parameters.length === 0) {
    return null;
  }

  return (
    <Group small gap vertical overflow>
      <GroupTitle keepSize>{translate('authentication_team_meta_parameters')}</GroupTitle>
      <ObjectPropertyInfoForm state={state.metaParameters} properties={parameters} disabled={disabled} keepSize tiny />
    </Group>
  );
});

function useTeamMetaParameters(): readonly TeamMetaParameter[] {
  const session = useEffectSession();
  const sessionResource = useService(SessionResource);
  const sessionExpireService = useService(SessionExpireService);
  const localizationService = useService(LocalizationService);
  const expired = sessionExpireService.expired;
  const snapshot = useAtomValue(teamMetaParametersSnapshot);

  useEffect(() => {
    if (session?.active && !expired && snapshot.loaded && snapshot.needsRead) {
      void readTeamMetaParameters(session, sessionResource, () => sessionExpireService.expired, localizationService.currentLanguage).catch(() => {});
    }
  }, [expired, localizationService, session, sessionExpireService, sessionResource, snapshot]);

  if (!session?.active || expired) {
    return [];
  }

  const isExpired = () => sessionExpireService.expired;
  const { failure, loaded, needsRead, parameters, waiting } = snapshot;

  if (failure) {
    const cause = Cause.squash(failure);
    throw new LoadingError(
      () => {
        void readTeamMetaParameters(session, sessionResource, isExpired, localizationService.currentLanguage, failure).catch(() => {});
      },
      cause instanceof Error ? cause.message : undefined,
      { cause },
    );
  }

  if (!loaded && (needsRead || waiting)) {
    throw Promise.resolve()
      .then(() => readTeamMetaParameters(session, sessionResource, isExpired, localizationService.currentLanguage))
      .catch(() => {});
  }

  return parameters;
}
