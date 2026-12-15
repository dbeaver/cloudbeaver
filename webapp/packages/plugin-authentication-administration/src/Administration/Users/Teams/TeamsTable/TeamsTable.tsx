/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { reaction } from 'mobx';

import { Link, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { TeamInfo } from '@cloudbeaver/core-authentication';
import {
  ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH,
  ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT,
  ADMINISTRATION_TABLE_DEFAULT_SELECTION_COLUMN_WIDTH,
  AdministrationTable,
  AdministrationTableStyles,
  type IAdministrationTableColumn,
} from '@cloudbeaver/core-administration';
import { DataGrid, useCellCopy, useCreateGridReactiveValue, TableRowSelect } from '@cloudbeaver/plugin-data-grid';

import { TeamsTableOptionsPanelService } from './TeamsTableOptionsPanelService.js';
import { Command } from '@dbeaver/ui-kit';

interface Props {
  teams: TeamInfo[];
}

const SELECT_COLUMN = { key: 'select', label: '', width: ADMINISTRATION_TABLE_DEFAULT_SELECTION_COLUMN_WIDTH };
const ID_COLUMN = { key: 'id', label: 'administration_teams_team_id', width: ADMINISTRATION_TABLE_DEFAULT_NAME_COLUMN_WIDTH };
const NAME_COLUMN = { key: 'name', label: 'administration_teams_team_name' };
const DESCRIPTION_COLUMN = { key: 'description', label: 'administration_teams_team_description' };

export const TEAM_COLUMNS: IAdministrationTableColumn[] = [SELECT_COLUMN, ID_COLUMN, NAME_COLUMN, DESCRIPTION_COLUMN];

export const TeamsTable = observer<Props>(function TeamsTable({ teams }) {
  const translate = useTranslate();
  const styles = useS(AdministrationTableStyles);
  const cellCopy = useCellCopy();
  const teamsTableOptionsPanelService = useService(TeamsTableOptionsPanelService);

  const columnsCount = useCreateGridReactiveValue(() => TEAM_COLUMNS.length, null, [TEAM_COLUMNS]);
  const rowsCount = useCreateGridReactiveValue(
    () => teams.length,
    onValueChange => reaction(() => teams.length, onValueChange),
    [teams],
  );

  function getCell(rowIdx: number, colIdx: number) {
    const row = teams[rowIdx];
    const column = TEAM_COLUMNS[colIdx];

    if (!row || !column) {
      return null;
    }

    if (column.key === SELECT_COLUMN.key) {
      return <TableRowSelect id={row.teamId} />;
    }

    if (column.key === ID_COLUMN.key) {
      return (
        <Command
          render={<div />}
          tabIndex={0}
          title={row.teamId}
          className="tw:flex tw:cursor-pointer tw:items-center tw:gap-2 tw:outline-none!"
          onClick={() => teamsTableOptionsPanelService.open(row.teamId)}
        >
          <Link truncate>{row.teamId}</Link>
        </Command>
      );
    }

    if (column.key === NAME_COLUMN.key) {
      const name = row.teamName ?? '';
      return <span title={name}>{name}</span>;
    }

    if (column.key === DESCRIPTION_COLUMN.key) {
      return (
        <span className="tw:block tw:truncate tw:[contain:inline-size]" title={row.description}>
          {row.description}
        </span>
      );
    }

    return null;
  }

  const cell = useCreateGridReactiveValue(getCell, (onValueChange, rowIdx, colIdx) => reaction(() => getCell(rowIdx, colIdx), onValueChange), [
    TEAM_COLUMNS,
    teams,
    teamsTableOptionsPanelService,
  ]);

  function getHeaderText(colIdx: number) {
    return translate(TEAM_COLUMNS[colIdx]?.label) ?? '';
  }

  function getHeaderElement(colIdx: number) {
    if (colIdx === 0) {
      return <TableRowSelect isRoot />;
    }

    return getHeaderText(colIdx);
  }

  const headerElement = useCreateGridReactiveValue(
    getHeaderElement,
    (onValueChange, colIdx) => reaction(() => getHeaderElement(colIdx), onValueChange),
    [TEAM_COLUMNS, translate],
  );

  const headerText = useCreateGridReactiveValue(getHeaderText, (onValueChange, colIdx) => reaction(() => getHeaderText(colIdx), onValueChange), [
    TEAM_COLUMNS,
    translate,
  ]);

  return (
    <AdministrationTable>
      <DataGrid
        columnCount={columnsCount}
        rowCount={rowsCount}
        getHeaderResizable={colIdx => colIdx > 0}
        getHeaderHeight={() => ADMINISTRATION_TABLE_DEFAULT_HEADER_HEIGHT}
        getRowHeight={() => ADMINISTRATION_TABLE_DEFAULT_ROW_HEIGHT}
        getHeaderWidth={colIdx => TEAM_COLUMNS[colIdx]?.width ?? 'auto'}
        getHeaderPinned={colIdx => colIdx <= 0}
        headerText={headerText}
        headerElement={headerElement}
        cell={cell}
        className={s(styles, { table: true })}
        onCellKeyDown={cellCopy.handleKeyDown}
      />
    </AdministrationTable>
  );
});
