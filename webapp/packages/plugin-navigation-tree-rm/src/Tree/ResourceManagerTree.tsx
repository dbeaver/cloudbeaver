/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useMemo } from 'react';

import { s, useS, useUserData, useActiveUserAdmission } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { ProjectsNavNodeService } from '@cloudbeaver/core-navigation-tree';
import { useActiveProjects } from '@cloudbeaver/core-projects';
import { useResourceProjectRoots } from './useResourceProjectRoots.js';
import { getRmResourcePath, RESOURCES_NODE_PATH } from '@cloudbeaver/core-resource-manager';
import { CaptureView } from '@cloudbeaver/core-view';
import {
  createElementsTreeSettings,
  ElementsTreeLoader,
  getNavigationTreeUserSettingsId,
  type IElementsTreeSettings,
  NavigationTreeService,
  useNavigationTreeBranches,
  useNavigationNodes,
  validateElementsTreeSettings,
} from '@cloudbeaver/plugin-navigation-tree';
import { ResourceManagerService } from '@cloudbeaver/plugin-resource-manager';
import { UserConfigurationStorage } from '@cloudbeaver/core-authentication';

import { navigationTreeProjectFilter } from './ProjectsRenderer/navigationTreeProjectFilter.js';
import { navigationTreeProjectSearchCompare } from './ProjectsRenderer/navigationTreeProjectSearchCompare.js';
import { navigationTreeProjectsExpandStateGetter } from './ProjectsRenderer/navigationTreeProjectsExpandStateGetter.js';
import { navigationTreeProjectsRendererRenderer } from './ProjectsRenderer/navigationTreeProjectsRendererRenderer.js';
import { navigationTreeResourceTypeFilter } from './ProjectsRenderer/navigationTreeResourceTypeFilter.js';
import { ProjectsSettingsPlaceholderElement } from './ProjectsRenderer/ProjectsSettingsForm.js';
import { navigationTreeResourceExpandStateGetter } from './ResourceFolderRenderer/navigationTreeResourceExpandStateGetter.js';
import style from './ResourceManagerTree.module.css';
import { ResourceManagerTreeCaptureViewContext } from './ResourceManagerTreeCaptureViewContext.js';
import { transformResourceNodeInfo } from './ResourceRenderer/transformResourceNodeInfo.js';

interface Props extends React.PropsWithChildren {
  resourceTypeId?: string;
}

export const ResourceManagerTree: React.FC<Props> = observer(function ResourceManagerTree({ resourceTypeId, children }) {
  const styles = useS(style);
  const root = RESOURCES_NODE_PATH;

  const projectsNavNodeService = useService(ProjectsNavNodeService);
  const activeProjects = useActiveProjects();
  const { getNode } = useNavigationNodes();
  const navigationTreeService = useService(NavigationTreeService);
  const resourceManagerService = useService(ResourceManagerService);
  const userConfigurationStorage = useService(UserConfigurationStorage);

  const admit = useActiveUserAdmission(resourceManagerService);

  const branches = useNavigationTreeBranches(root, admit);

  const key = useMemo(() => activeProjects.map(project => getRmResourcePath(project.id)), [activeProjects]);
  useResourceProjectRoots(key);

  const settings = useUserData<IElementsTreeSettings>(
    getNavigationTreeUserSettingsId(root),
    createElementsTreeSettings,
    () => {},
    validateElementsTreeSettings,
    userConfigurationStorage,
  );

  const projectsRendererRenderer = useMemo(
    () => navigationTreeProjectsRendererRenderer(getNode, resourceManagerService, projectsNavNodeService, resourceTypeId),
    [getNode, resourceManagerService, projectsNavNodeService, resourceTypeId],
  );

  const resourceExpandStateGetter = useMemo(
    () => navigationTreeResourceExpandStateGetter(resourceManagerService, projectsNavNodeService, resourceTypeId),
    [resourceManagerService, projectsNavNodeService, resourceTypeId],
  );

  const projectsExpandStateGetter = useMemo(
    () => navigationTreeProjectsExpandStateGetter(activeProjects, projectsNavNodeService),
    [activeProjects, projectsNavNodeService],
  );

  const transformResourceNode = useMemo(
    () => transformResourceNodeInfo(projectsNavNodeService, getNode, resourceTypeId),
    [projectsNavNodeService, getNode, resourceTypeId],
  );

  const projectFilter = useMemo(
    () => navigationTreeProjectFilter(projectsNavNodeService, activeProjects, resourceManagerService, resourceTypeId),
    [projectsNavNodeService, activeProjects, resourceManagerService, resourceTypeId],
  );

  const resourceTypeFilter = useMemo(
    () => navigationTreeResourceTypeFilter(projectsNavNodeService, resourceTypeId),
    [projectsNavNodeService, resourceTypeId],
  );

  const settingsElements = useMemo(() => [ProjectsSettingsPlaceholderElement], []);

  return (
    <CaptureView view={navigationTreeService} className={s(styles, { captureView: true })}>
      <ResourceManagerTreeCaptureViewContext resourceTypeId={resourceTypeId} />
      <ElementsTreeLoader
        ref={branches.tree}
        root={root}
        getChildren={branches.getChildren}
        getListing={branches.getListing}
        loadChildren={branches.loadChildren}
        settings={settings}
        nodeInfoTransformers={[transformResourceNode]}
        filters={[resourceTypeFilter, projectFilter]}
        renderers={[projectsRendererRenderer]}
        expandStateGetters={[projectsExpandStateGetter, resourceExpandStateGetter]}
        navNodeFilterCompare={navigationTreeProjectSearchCompare}
        settingsElements={settingsElements}
        className={s(styles, { elementsTreeLoader: true })}
        emptyPlaceholder={() => (
          <div className={s(styles, { center: true })}>
            <div className={s(styles, { message: true })}>{children}</div>
          </div>
        )}
        onBranchClosed={branches.releaseBranch}
        onOpen={node => navigationTreeService.navToNode(node.uri, node.parentId)}
      />
    </CaptureView>
  );
});
