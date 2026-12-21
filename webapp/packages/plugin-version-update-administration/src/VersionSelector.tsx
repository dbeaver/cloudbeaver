/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { type ComponentProps, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';

import { Select, Container, Group, GroupItem, GroupTitle, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ServerConfigResource } from '@cloudbeaver/core-root';
import type { IVersion } from '@cloudbeaver/core-version';
import { type InstructionComponent, VersionUpdateService } from '@cloudbeaver/core-version-update';

import { VersionInfo } from './VersionInfo.js';
import styles from './VersionSelector.module.css';

interface Props {
  versions: IVersion[];
  latest: string | undefined;
}

export type RenderVersionInstruction = (
  Instruction: InstructionComponent,
  props: Omit<ComponentProps<InstructionComponent>, 'containerId'>,
) => ReactNode;

export type UseVersionSelectorPresentation = () => {
  translate: ReturnType<typeof useTranslate>;
  renderSelect: (props: ComponentProps<typeof Select<string, IVersion>>) => ReactNode;
};

const renderLegacySelect: ReturnType<UseVersionSelectorPresentation>['renderSelect'] = props => <Select {...props} />;

function useLegacyVersionSelectorPresentation(): ReturnType<UseVersionSelectorPresentation> {
  return { translate: useTranslate(), renderSelect: renderLegacySelect };
}

function useLegacyVersionInstruction(): RenderVersionInstruction {
  const serverConfigResource = useService(ServerConfigResource);

  return (Instruction, props) => <Instruction {...props} containerId={serverConfigResource.data?.containerId} />;
}

export function createVersionSelector(
  useVersionUpdate: () => Pick<VersionUpdateService, 'versionInstructionGetter' | 'subscribe' | 'getSnapshot'>,
  useInstruction: () => RenderVersionInstruction = useLegacyVersionInstruction,
  usePresentation: UseVersionSelectorPresentation = useLegacyVersionSelectorPresentation,
  Info: typeof VersionInfo = VersionInfo,
  useStyles: (styleSource: typeof styles) => typeof styles = useS,
): React.FC<Props> {
  return observer<Props>(function VersionSelector({ versions, latest }) {
    const versionUpdateService = useVersionUpdate();
    const instructionLink = useSyncExternalStore(versionUpdateService.subscribe, versionUpdateService.getSnapshot);
    const renderInstruction = useInstruction();
    const { translate, renderSelect } = usePresentation();
    const style = useStyles(styles);

    const [selected, setSelected] = useState('');

    useEffect(() => {
      if (latest) {
        setSelected(latest);
      }
    }, [latest]);

    const version = versions.find(v => v.number === selected);
    const Instruction = versionUpdateService.versionInstructionGetter?.();

    return (
      <Container gap>
        <Group className={s(style, { group: true })} gap large>
          {renderSelect({
            items: versions,
            keySelector: value => value.number,
            valueSelector: value => value.number,
            value: selected,
            tiny: true,
            onSelect: value => setSelected(value),
            children: translate('plugin_version_update_administration_version_selector_label'),
          })}
          {version && Instruction && (
            <GroupItem>{renderInstruction(Instruction, { link: instructionLink, className: s(style, { instruction: true }), version })}</GroupItem>
          )}
          <GroupTitle>{translate('plugin_version_update_administration_recommendations_label')}</GroupTitle>
          <GroupItem>
            <h4>
              <b>{translate('plugin_version_update_administration_recommendations')}</b>
            </h4>
          </GroupItem>
        </Group>
        {version && <Info item={version.number} />}
      </Container>
    );
  });
}

export const VersionSelector = createVersionSelector(() => useService(VersionUpdateService));
