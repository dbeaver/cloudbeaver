/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  Button,
  CommonDialogBody,
  CommonDialogFooter,
  CommonDialogHeader,
  CommonDialogWrapper,
  InfoItem,
  StatusMessage,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import type { DialogComponentProps } from '@cloudbeaver/core-dialogs';
import { TabList, TabPanelList, TabsState } from '@cloudbeaver/core-ui';

import { NavFiltersFormService } from '../NavFiltersFormService.js';
import styles from './NavigationTreeFiltersDialog.module.css';
import { type INavFiltersPayload, useNavFiltersDialog } from './useNavFiltersDialog.js';

export const NavigationTreeFiltersDialog = observer<DialogComponentProps<INavFiltersPayload>>(function NavigationTreeFiltersDialog(props) {
  const translate = useTranslate();
  const style = useS(styles);
  const navFiltersFormService = useService(NavFiltersFormService);
  const { filtersByScope, model, scope, path, disabled, canApply, select, close, submit } = useNavFiltersDialog(props);
  const { form, part } = model;
  const title = translate('plugin_navigation_tree_filters_configuration', undefined, { name: props.payload.node.name });
  const applyLabel = scope === 'allUsers' ? 'plugin_navigation_tree_filters_apply_all_users' : 'plugin_navigation_tree_filters_apply_user';

  return (
    <CommonDialogWrapper size="large" aria-label={title} className={style['dialog']}>
      <CommonDialogHeader
        className={style['header']}
        title={title}
        subTitle={
          <span className={style['path']} title={path}>
            {path}
          </span>
        }
        icon="filter"
        onReject={disabled ? undefined : close}
      />
      <CommonDialogBody noOverflow>
        {part.exception && (
          <StatusMessage
            exception={part.exception}
            message={
              part.isLoaded() && !part.isOutdated() ? 'plugin_navigation_tree_filters_submit_fail' : 'plugin_navigation_tree_filters_load_fail'
            }
          />
        )}
        <div className={style['content']} inert={disabled || !part.isLoaded()}>
          <TabsState container={navFiltersFormService.parts} formState={form} filtersByScope={filtersByScope} currentTabId={scope} onChange={select}>
            <TabList aria-label="plugin_navigation_tree_filters_scope" underline />
            <TabPanelList contents />
          </TabsState>
          <div className={style['hints']}>
            <div aria-live="polite">
              {model.editValid ? (
                <InfoItem info="plugin_navigation_tree_filters_info" icon="/icons/preload/info_icon_sm.svg" compact />
              ) : (
                <InfoItem className={style['error']} info="plugin_navigation_tree_filters_invalid" icon="/icons/preload/error_icon_sm.svg" compact />
              )}
            </div>
            <InfoItem info="plugin_navigation_tree_filters_hint" icon="/icons/preload/info_icon_sm.svg" compact />
            <InfoItem info="plugin_navigation_tree_filters_ai_hint" icon="/icons/preload/info_icon_sm.svg" compact />
          </div>
        </div>
      </CommonDialogBody>
      <CommonDialogFooter>
        <div className={style['footerContainer']}>
          <Button variant="secondary" disabled={disabled} onClick={close}>
            {translate('ui_close')}
          </Button>
          <Button disabled={!canApply} loader onClick={submit}>
            {translate(filtersByScope['allUsers'] ? applyLabel : 'ui_apply')}
          </Button>
        </div>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
