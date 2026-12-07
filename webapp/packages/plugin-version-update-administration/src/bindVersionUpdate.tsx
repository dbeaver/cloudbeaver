/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2026-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useContext } from 'react';

import { useBoundShellTheme } from '@cloudbeaver/core-app';
import { BoundSelect, TranslationRenderContext, useSWithTheme, useTranslate } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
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

export function bindVersionUpdate(provider: IServiceProvider, versionUpdate: VersionUpdateService): typeof VersionUpdate {
  const useVersionUpdate = () => versionUpdate;

  function useRootTranslationSource(): NonNullable<React.ContextType<typeof TranslationRenderContext>>['source'] {
    const translation = useContext(TranslationRenderContext);

    if (translation?.provider !== provider) {
      throw new Error('Version Update translation provider does not match its registration');
    }

    return translation.source;
  }

  function useRootTranslation(): TranslateFn {
    return useRootTranslationSource().translate;
  }

  const useRootSelectorPresentation: UseVersionSelectorPresentation = () => {
    const source = useRootTranslationSource();

    return { translate: source.translate, renderSelect: props => <BoundSelect {...props} translationSource={source} /> };
  };

  function createPanels(
    useTranslation: typeof useTranslate = useTranslate,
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

  const legacyTranslation = createPanels();
  const rootTranslation = createPanels(useRootTranslation, undefined, useRootSelectorPresentation);
  const shellPresentation = createPanels(useRootTranslation, useShellStyles, useRootSelectorPresentation);

  return function ProviderVersionUpdate(props) {
    const currentProvider = useCurrentServiceProvider();
    const session = useServerContainerIdSession();
    const translation = useContext(TranslationRenderContext);
    const theme = useBoundShellTheme();

    if (currentProvider !== provider) {
      return <VersionUpdate {...props} />;
    }

    const translatedPanels = theme ? shellPresentation : rootTranslation;
    const panels = translation?.provider === provider ? translatedPanels : legacyTranslation;
    const Panel = session ? panels.sessionConfig : panels.legacyConfig;

    return <Panel {...props} />;
  };
}
