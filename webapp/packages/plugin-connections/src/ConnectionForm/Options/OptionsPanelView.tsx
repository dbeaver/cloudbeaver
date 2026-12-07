/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { useAutoLoad, usePlaceholder } from '@cloudbeaver/core-blocks';
import type { TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import type { ILoadableState } from '@cloudbeaver/core-utils';

import type { IConnectionFormProps } from '../IConnectionFormState.js';
import type { ConnectionFormService } from '../ConnectionFormService.js';
import { getConnectionFormOptionsPart } from './getConnectionFormOptionsPart.js';
import { OptionsEntry } from './OptionsEntry.js';

export type OptionsPanelProps = React.ComponentProps<TabContainerPanelComponent<IConnectionFormProps>>;

export interface IOptionsPanelViewProps {
  panelProps: OptionsPanelProps;
  optionsPresentationContainer: ConnectionFormService['optionsPresentationContainer'];
}

export function createOptionsPanelView<Props extends IOptionsPanelViewProps>(
  useLoadOptions: (props: Props, component: { name: string }, part: ILoadableState) => void,
): React.FC<Props> {
  return observer<Props>(function OptionsPanelView(viewProps) {
    const { panelProps: props, optionsPresentationContainer } = viewProps;
    const optionsPart = getConnectionFormOptionsPart(props.formState);

    useLoadOptions(viewProps, OptionsPanelView, optionsPart);

    const [presentation] = usePlaceholder({ container: optionsPresentationContainer, props });
    const Presentation = presentation?.component ?? OptionsEntry;

    return <Presentation {...props} />;
  });
}

export const OptionsPanelView = createOptionsPanelView(function useCompatibilityLoadOptions(_props, component, part) {
  useAutoLoad(component, part);
});
