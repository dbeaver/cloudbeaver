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
  s,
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
  const { formState } = props.payload;
  const { editors, editor, scope, path, disabled, canApply, applied, select, close, submit } = useNavFiltersDialog(props);
  const applyLabel = scope === 'shared' ? 'plugin_navigation_tree_filters_apply_shared' : 'plugin_navigation_tree_filters_apply_user';

  return (
    <CommonDialogWrapper size="large" className={style['dialog']}>
      <CommonDialogHeader
        className={style['header']}
        title={translate('plugin_navigation_tree_filters_configuration', undefined, { name: props.payload.node.name })}
        subTitle={
          <span className={style['path']} title={path}>
            {path}
          </span>
        }
        icon="filter"
        onReject={disabled ? undefined : close}
      />
      <CommonDialogBody noOverflow>
        <div className={s(style, { content: true })} inert={disabled}>
          <TabsState container={navFiltersFormService.parts} formState={formState} editors={editors} currentTabId={scope} onChange={select}>
            <TabList aria-label="plugin_navigation_tree_filters_scope" underline />
            <TabPanelList contents />
          </TabsState>
          <div className={style['hints']}>
            <div aria-live="polite">
              {editor.editValid ? (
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
        <div className={s(style, { footerContainer: true })}>
          <span className={style['status']} role="status">
            {applied && !editor.dirty && translate('plugin_navigation_tree_filters_applied')}
          </span>
          <Button variant="secondary" disabled={disabled} onClick={close}>
            {translate('ui_close')}
          </Button>
          <Button disabled={!canApply} loader onClick={submit}>
            {translate(editors['shared'] ? applyLabel : 'ui_apply')}
          </Button>
        </div>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
