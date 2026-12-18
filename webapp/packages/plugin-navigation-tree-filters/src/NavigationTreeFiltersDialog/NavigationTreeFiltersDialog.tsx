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
  Radio,
  RadioGroup,
  s,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import type { DialogComponentProps } from '@cloudbeaver/core-dialogs';

import { FiltersTable } from './FiltersTable.js';
import styles from './NavigationTreeFiltersDialog.module.css';
import { type INavFiltersPayload, useNavFiltersDialog } from './useNavFiltersDialog.js';

export const NavigationTreeFiltersDialog = observer<DialogComponentProps<INavFiltersPayload>>(function NavigationTreeFiltersDialog(props) {
  const translate = useTranslate();
  const style = useS(styles);
  const { part, path, disabled, canApply, select, close, submit } = useNavFiltersDialog(props);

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
          <div className={s(style, { scope: true })}>
            {part.initialState.shared ? (
              <RadioGroup name="scope" aria-label={translate('plugin_navigation_tree_filters_scope')} value={part.scope} onChange={select}>
                <Radio value="user" small keepSize>
                  {translate('plugin_navigation_tree_filters_user')}
                </Radio>
                <Radio value="shared" small keepSize>
                  {translate('plugin_navigation_tree_filters_shared')}
                </Radio>
              </RadioGroup>
            ) : (
              translate('plugin_navigation_tree_filters_user')
            )}
          </div>
          <div key={part.scope} className={s(style, { tablesContainer: true })}>
            <FiltersTable title={translate('plugin_navigation_tree_filters_include')} part={part} list="include" />
            <FiltersTable title={translate('plugin_navigation_tree_filters_exclude')} part={part} list="exclude" />
          </div>
          <div className={style['hints']}>
            <div aria-live="polite">
              {part.editValid ? (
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
          <Button variant="secondary" disabled={disabled} onClick={close}>
            {translate('ui_close')}
          </Button>
          <Button disabled={!canApply} loader onClick={submit}>
            {translate('ui_apply')}
          </Button>
        </div>
      </CommonDialogFooter>
    </CommonDialogWrapper>
  );
});
