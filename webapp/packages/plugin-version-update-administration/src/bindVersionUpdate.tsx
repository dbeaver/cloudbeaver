/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { BoundSelect, useSWithTheme, type useTranslate } from '@cloudbeaver/core-blocks';
import type { ProductSession } from '@cloudbeaver/core-root/module';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import type { TranslateFn } from '@cloudbeaver/core-localization';
import { useServerContainerIdSession } from '@cloudbeaver/core-root/ServerConfiguration/react/useServerContainerId.js';
import type { VersionUpdateService } from '@cloudbeaver/core-version-update';

import { SessionVersionInstruction } from './SessionVersionInstruction.js';
import { createVersionChecker } from './VersionChecker.js';
import { createVersionInfo } from './VersionInfo.js';
import { createVersionSelector, type RenderVersionInstruction, type UseVersionSelectorPresentation } from './VersionSelector.js';
import { createVersionUpdate, VersionUpdate } from './VersionUpdate.js';

const renderSessionInstruction: RenderVersionInstruction = (Instruction, props) => <SessionVersionInstruction {...props} Instruction={Instruction} />;

function useShellStyles(styles: Record<string, string>): Record<string, string> {
  return useSWithTheme(useBoundShellTheme(), styles);
}

export function bindVersionUpdate(
  { application, localization }: Pick<ProductSession['Service'], 'application' | 'localization'>,
  versionUpdate: VersionUpdateService,
): typeof VersionUpdate {
  const useVersionUpdate = () => versionUpdate;

  function useRootTranslation(): TranslateFn {
    return localization.translate;
  }

  const useRootSelectorPresentation: UseVersionSelectorPresentation = () => {
    const source = localization;

    return { translate: source.translate, renderSelect: props => <BoundSelect {...props} translationSource={source} /> };
  };

  function createPanels(
    useTranslation: typeof useTranslate,
    useStyles?: typeof useShellStyles,
    useSelectorPresentation?: UseVersionSelectorPresentation,
  ) {
    const Checker = createVersionChecker(useVersionUpdate, useTranslation);
    const Info = createVersionInfo(useTranslation, useStyles);

    return {
      legacyConfig: createVersionUpdate(
        useVersionUpdate,
        Checker,
        createVersionSelector(useVersionUpdate, undefined, useSelectorPresentation, Info, useStyles),
        useTranslation,
        useStyles,
      ),
      sessionConfig: createVersionUpdate(
        useVersionUpdate,
        Checker,
        createVersionSelector(useVersionUpdate, () => renderSessionInstruction, useSelectorPresentation, Info, useStyles),
        useTranslation,
        useStyles,
      ),
    };
  }

  const rootTranslation = createPanels(useRootTranslation, undefined, useRootSelectorPresentation);
  const shellPresentation = createPanels(useRootTranslation, useShellStyles, useRootSelectorPresentation);

  return function ScopedVersionUpdate(props) {
    const owner = useEffectApplicationSessionOwner();
    const session = useServerContainerIdSession();
    const theme = useBoundShellTheme();

    if (owner !== application) {
      return null;
    }

    const panels = theme ? shellPresentation : rootTranslation;
    const Panel = session ? panels.sessionConfig : panels.legacyConfig;

    return <Panel {...props} />;
  };
}
