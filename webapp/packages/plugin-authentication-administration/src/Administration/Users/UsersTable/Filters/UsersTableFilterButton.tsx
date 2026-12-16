/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { IconOrImage, s, ToolbarAction, ToolbarActions, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { Button, Popover, Radio, RadioGroup, usePopoverStore } from '@dbeaver/ui-kit';

import styles from './UsersTableFilters.module.css';
import { DEFAULT_USER_ROLE, DEFAULT_USER_STATUS, type IUserFilters, USER_STATUSES } from './useUsersTableFilters.js';
import { useUsersTableFiltersDraft } from './useUsersTableFiltersDraft.js';

interface Props {
  filters: IUserFilters;
  roles: readonly string[];
}

export const UsersTableFilterButton = observer<Props>(function UsersTableFilterButton({ filters, roles }) {
  const translate = useTranslate();
  const style = useS(styles);
  const label = translate('ui_filter');
  const activeCount = Number(filters.status !== DEFAULT_USER_STATUS) + Number(filters.role !== DEFAULT_USER_ROLE);
  const draft = useUsersTableFiltersDraft(filters);
  const popover = usePopoverStore({
    placement: 'bottom-start',
    setOpen(open) {
      if (open) {
        draft.syncFromFilters();
      }
    },
  });

  function apply() {
    draft.apply();
    popover.hide();
  }

  return (
    <Popover store={popover}>
      <div className={s(style, { triggerContainer: true })}>
        <ToolbarActions>
          <Popover.PopoverDisclosure
            render={<ToolbarAction active={activeCount > 0} />}
            className={s(style, { trigger: true })}
            aria-label={activeCount > 0 ? `${label} (${activeCount})` : label}
            title={label}
          >
            <IconOrImage className="tw:w-full tw:h-full" icon="filter" />
          </Popover.PopoverDisclosure>
        </ToolbarActions>
        {activeCount > 0 && (
          <span className={s(style, { badge: true })} aria-hidden>
            {activeCount}
          </span>
        )}
      </div>
      <Popover.PopoverContent className={s(style, { popover: true })} aria-label={label} gutter={6} portal autoFocusOnShow unmountOnHide>
        <div className={s(style, { groups: true })}>
          <RadioGroup
            label={translate('authentication_user_status')}
            value={draft.status}
            setValue={value => {
              const status = USER_STATUSES.find(option => option.value === value);

              if (status) {
                draft.setStatus(status.value);
              }
            }}
            vertical
          >
            {USER_STATUSES.map(status => (
              <Radio key={status.value} value={status.value}>
                {translate(status.label)}
              </Radio>
            ))}
          </RadioGroup>
          {roles.length > 0 && (
            <RadioGroup
              label={translate('authentication_user_role')}
              value={draft.role}
              setValue={role => {
                if (typeof role === 'string') {
                  draft.setRole(role);
                }
              }}
              vertical
            >
              <Radio value={DEFAULT_USER_ROLE}>{translate('authentication_administration_users_filters_status_all')}</Radio>
              {roles.map(role => (
                <Radio key={role} value={role}>
                  {role}
                </Radio>
              ))}
            </RadioGroup>
          )}
        </div>
        <div className={s(style, { actions: true })}>
          <Button type="button" variant="ghost" size="small" onClick={draft.reset}>
            {translate('ui_reset')}
          </Button>
          <Button type="button" variant="primary" size="small" onClick={apply}>
            {translate('ui_apply')}
          </Button>
        </div>
      </Popover.PopoverContent>
    </Popover>
  );
});
