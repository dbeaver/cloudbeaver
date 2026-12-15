/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { compareTeams, TeamsResource } from '@cloudbeaver/core-authentication';
import {
  AdministrationPageHeader,
  AdministrationPageContent,
  AdministrationPageTitle,
  AdministrationTableSkeleton,
} from '@cloudbeaver/core-administration';
import {
  Filter,
  IconOrImage,
  Loader,
  Placeholder,
  s,
  ToolbarAction,
  ToolbarActions,
  useResource,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import { getLoaderState } from '@cloudbeaver/core-utils';
import { TableSelectionContext, useTableSelection } from '@cloudbeaver/plugin-data-grid';
import { isDefined } from '@dbeaver/js-helpers';

import { CreateTeamButton } from './CreateTeamButton.js';
import { DeleteTeamsButton } from './DeleteTeamsButton.js';
import { TeamsTable } from './TeamsTable.js';
import style from '../../shared/UsersAdministration.module.css';
import { TeamsAdministrationService } from '../TeamsAdministrationService.js';
import { useTeamsTableFilters } from './Filters/useTeamsTableFilters.js';
import { TeamsTableContext } from './TeamsTableContext.js';
import { useTeamsTable } from './useTeamsTable.js';

export const TeamsPage = observer(function TeamsPage() {
  const translate = useTranslate();
  const styles = useS(style);
  const teamsAdministrationService = useService(TeamsAdministrationService);
  const teamsLoader = useResource(TeamsPage, TeamsResource, CachedMapAllKey);
  const teams = teamsLoader.tryGetData.filter(isDefined).sort(compareTeams);
  const filters = useTeamsTableFilters(teams);
  const selection = useTableSelection(filters.filteredTeams.map(team => team.teamId));
  const table = useTeamsTable(selection);

  const actionsLoading = (
    <>
      <DeleteTeamsButton />
      <CreateTeamButton disabled />
    </>
  );

  return (
    <TeamsTableContext value={{ selection, table }}>
      <AdministrationPageHeader
        actionsSlot={teamsLoader.isLoaded() ? <Placeholder container={teamsAdministrationService.actions} /> : actionsLoading}
        actionsLoadingSlot={actionsLoading}
      >
        <AdministrationPageTitle docLink={WEBSITE_LINKS.TEAMS_DOCUMENTATION_PAGE}>
          {translate('administration_teams_tab_title')}
        </AdministrationPageTitle>
      </AdministrationPageHeader>
      <AdministrationPageContent>
        <div className={s(styles, { toolbar: true })}>
          <Filter
            className="tw:w-full tw:max-w-sm"
            placeholder={translate('administration_teams_search_placeholder')}
            value={filters.search}
            onChange={filters.setSearch}
          />
          <ToolbarActions className="tw:ml-auto">
            <ToolbarAction
              aria-label={translate('administration_teams_refresh_tooltip')}
              title={translate('administration_teams_refresh_tooltip')}
              disabled={!teamsLoader.isLoaded() || table.processing}
              onClick={table.update}
            >
              <IconOrImage className="tw:w-full tw:h-full" icon="refresh" viewBox="0 0 24 24" />
            </ToolbarAction>
          </ToolbarActions>
        </div>

        <div className={s(styles, { tableContainer: true })}>
          <Loader
            state={getLoaderState(teamsLoader)}
            loading={!teamsLoader.isLoaded() && !teamsLoader.isError()}
            fallback={<AdministrationTableSkeleton />}
          >
            <TableSelectionContext value={selection}>
              <TeamsTable teams={filters.filteredTeams} />
            </TableSelectionContext>
          </Loader>
        </div>
      </AdministrationPageContent>
    </TeamsTableContext>
  );
});
