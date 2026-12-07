/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useMemo } from 'react';

import { UserConfigurationStorage } from '@cloudbeaver/core-authentication';
import { s, SContext, type StyleRegistry, Translate, useS, useUserData } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectsNavNodeService, ROOT_NODE_PATH } from '@cloudbeaver/core-navigation-tree';

import { useNavigationNodes } from '../NodesManager/useNavigationNodes.js';
import { ProjectsService } from '@cloudbeaver/core-projects';
import { CaptureView } from '@cloudbeaver/core-view';
import { useConnectionTypeLoader } from '@cloudbeaver/core-connections';

import { ElementsTreeToolsStyles } from '../index.js';
import { NavNodeViewService } from '../NodesManager/NavNodeView/NavNodeViewService.js';
import { navigationTreeConnectionGroupFilter } from './ConnectionGroup/navigationTreeConnectionGroupFilter.js';
import { navigationTreeConnectionGroupRenderers } from './ConnectionGroup/navigationTreeConnectionGroupRenderer.js';
import { navTreeConnectionRenderer } from './ConnectionsRenderer/navTreeConnectionRenderer.js';
import { ElementsTree } from './ElementsTree/ElementsTree.js';
import {
  createElementsTreeSettings,
  validateElementsTreeSettings,
} from './ElementsTree/ElementsTreeTools/NavigationTreeSettings/createElementsTreeSettings.js';
import { ObjectsDescriptionSettingsPlaceholderElement } from './ElementsTree/ElementsTreeTools/NavigationTreeSettings/ObjectsDescriptionSettingsForm.js';
import { transformDescriptionNodeInfo } from './ElementsTree/transformDescriptionNodeInfo.js';
import { transformFilteredNodeInfo } from './ElementsTree/transformFilteredNodeInfo.js';
import type { IElementsTreeSettings } from './ElementsTree/useElementsTree.js';
import elementsTreeToolsStyles from './ElementsTreeTools.module.css';
import { getNavigationTreeUserSettingsId } from './getNavigationTreeUserSettingsId.js';
import style from './NavigationTree.module.css';
import { navigationTreeDuplicateFilter } from './navigationTreeDuplicateIdFilter.js';
import { NavigationTreeService } from './NavigationTreeService.js';
import { navigationTreeProjectFilter } from './ProjectsRenderer/navigationTreeProjectFilter.js';
import { navigationTreeProjectSearchCompare } from './ProjectsRenderer/navigationTreeProjectSearchCompare.js';
import { navigationTreeProjectsExpandStateGetter } from './ProjectsRenderer/navigationTreeProjectsExpandStateGetter.js';
import { navigationTreeProjectsRendererRenderer } from './ProjectsRenderer/navigationTreeProjectsRendererRenderer.js';
import { ProjectsSettingsPlaceholderElement } from './ProjectsRenderer/ProjectsSettingsForm.js';
import { useNavigationTree } from './useNavigationTree.js';
import { useNavigationTreeBranches } from './useNavigationTreeBranches.js';
import { TableContentsSettingsPlaceholderElement } from './ElementsTree/ElementsTreeTools/NavigationTreeSettings/TableContentsSettingsForm.js';

const registry: StyleRegistry = [
  [
    ElementsTreeToolsStyles,
    {
      mode: 'append',
      styles: [elementsTreeToolsStyles],
    },
  ],
];

export const NavigationTree = observer(function NavigationTree() {
  const styles = useS(style);
  const projectsNavNodeService = useService(ProjectsNavNodeService);
  const projectsService = useService(ProjectsService);
  const navigationTreeService = useService(NavigationTreeService);
  const { getNode } = useNavigationNodes();
  const navNodeViewService = useService(NavNodeViewService);
  const userConfigurationStorage = useService(UserConfigurationStorage);

  useConnectionTypeLoader();

  const root = ROOT_NODE_PATH;
  const { tree, loadChildren, getListing, getChildren, releaseBranch } = useNavigationTreeBranches(root);
  const { handleOpen, handleSelect, handleSelectReset } = useNavigationTree();

  const connectionGroupFilter = useMemo(() => navigationTreeConnectionGroupFilter(), []);

  const settings = useUserData<IElementsTreeSettings>(
    getNavigationTreeUserSettingsId(root),
    createElementsTreeSettings,
    () => {},
    validateElementsTreeSettings,
    userConfigurationStorage,
  );

  const duplicateFilter = useMemo(() => navigationTreeDuplicateFilter(navNodeViewService), [navNodeViewService]);
  const connectionRenderer = useMemo(() => navTreeConnectionRenderer(getNode), [getNode]);
  const projectsRendererRenderer = useMemo(() => navigationTreeProjectsRendererRenderer(getNode), [getNode]);
  const projectsExpandStateGetter = useMemo(
    () => navigationTreeProjectsExpandStateGetter(projectsService, projectsNavNodeService),
    [projectsService, projectsNavNodeService],
  );

  const transformFilteredNode = useMemo(() => transformFilteredNodeInfo(getNode), [getNode]);
  const transformDescriptionNode = useMemo(() => transformDescriptionNodeInfo(getNode), [getNode]);
  const projectFilter = useMemo(
    () => navigationTreeProjectFilter(projectsNavNodeService, projectsService),
    [projectsNavNodeService, projectsService],
  );

  const settingsElements = useMemo(
    () => [ProjectsSettingsPlaceholderElement, ObjectsDescriptionSettingsPlaceholderElement, TableContentsSettingsPlaceholderElement],
    [],
  );

  return (
    <SContext registry={registry}>
      <CaptureView view={navigationTreeService} className={s(styles, { captureView: true })}>
        <ElementsTree
          ref={tree}
          root={root}
          localState={navigationTreeService.treeState}
          filters={[duplicateFilter, connectionGroupFilter, projectFilter]}
          renderers={[projectsRendererRenderer, ...navigationTreeConnectionGroupRenderers, connectionRenderer]}
          navNodeFilterCompare={navigationTreeProjectSearchCompare}
          nodeInfoTransformers={[transformFilteredNode, transformDescriptionNode]}
          expandStateGetters={[projectsExpandStateGetter]}
          settingsElements={settingsElements}
          className={s(styles, { elementsTree: true })}
          emptyPlaceholder={() => (
            <div className={s(styles, { center: true })}>
              <div className={s(styles, { message: true })}>
                <Translate token="app_navigationTree_empty_placeholder" />
              </div>
            </div>
          )}
          customSelect={handleSelect}
          customSelectReset={handleSelectReset}
          settings={settings}
          getChildren={getChildren}
          getListing={getListing}
          loadChildren={loadChildren}
          onBranchClosed={releaseBranch}
          onOpen={handleOpen}
        />
      </CaptureView>
    </SContext>
  );
});
