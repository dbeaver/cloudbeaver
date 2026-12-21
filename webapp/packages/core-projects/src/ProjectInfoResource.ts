/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { injectable } from '@cloudbeaver/core-di';
import { SyncExecutor } from '@cloudbeaver/core-executor';
import { type ResourceKeyList, resourceKeyList } from '@cloudbeaver/core-resource';
import { type RmResourceType, type ProjectInfo as SchemaProjectInfo } from '@cloudbeaver/core-sdk';
import type { ProjectInfo as NativeProjectInfo } from '@cloudbeaver/core-sdk/effect/projects';
import { type ILoadableState, LoadingError } from '@cloudbeaver/core-utils';
import { Cause } from 'effect';
import { observable, runInAction } from 'mobx';

import { createResourceOfType } from './createResourceOfType.js';
import { ProjectDirectoryBootstrap } from './Effect/compatibility/ProjectDirectoryBootstrap.js';
import { toLegacyProject } from './Effect/compatibility/toLegacyProject.js';
import { isProjectAccessDenied } from './Effect/state/errors/ProjectSnapshotUnavailable.js';

export type ProjectInfo = SchemaProjectInfo;
export type ProjectInfoResourceType = RmResourceType;

@injectable(() => [ProjectDirectoryBootstrap])
export class ProjectInfoResource {
  readonly onItemDelete = new SyncExecutor<ResourceKeyList<string>>();
  readonly onDataUpdate = new SyncExecutor();
  readonly onDataOutdated = new SyncExecutor<readonly string[]>();

  private projection?: NonNullable<ProjectDirectoryBootstrap['snapshot']>;
  private rows = new WeakMap<NativeProjectInfo, ProjectInfo>();
  private readonly directoryVersion = observable.box(0);

  constructor(private readonly directory: ProjectDirectoryBootstrap) {}

  get keys(): string[] {
    return this.snapshot?.displayProjects.map(project => project.id) ?? [];
  }

  get values(): ProjectInfo[] {
    return this.snapshot?.displayProjects.map(project => this.displayRow(project)) ?? [];
  }

  get(id: string): ProjectInfo | undefined {
    const project = this.snapshot?.displayProjects.find(project => project.id === id);
    return project && this.displayRow(project);
  }

  private get snapshot(): ProjectDirectoryBootstrap['snapshot'] {
    this.directoryVersion.get();
    return this.directory.snapshot;
  }

  private displayRow(project: NativeProjectInfo): ProjectInfo {
    let row = this.rows.get(project);

    if (!row) {
      row = toLegacyProject(project);
      this.rows.set(project, row);
    }

    return row;
  }

  acceptSessionChange(): void {
    this.projection = undefined;
    this.rows = new WeakMap();
    runInAction(() => {
      this.notifyDirectoryChange();
      this.onDataUpdate.execute();
    });
  }

  acceptSnapshot(): void {
    const snapshot = this.directory.snapshot;

    if (!snapshot || this.projection === snapshot) {
      return;
    }

    const previous = this.projection;
    this.projection = snapshot;

    if (snapshot.result._tag === 'Initial' && snapshot.acceptedRevision < 0) {
      this.rows = new WeakMap();
      runInAction(() => {
        this.notifyDirectoryChange();
        this.onDataUpdate.execute();
      });

      return;
    }

    const changed =
      !previous ||
      previous.displayProjects.length !== snapshot.displayProjects.length ||
      previous.displayProjects.some((project, index) => project !== snapshot.displayProjects[index]);

    runInAction(() => {
      this.notifyDirectoryChange();

      if (changed && previous) {
        const ids = new Set(snapshot.displayProjects.map(project => project.id));
        const removed = previous.displayProjects.filter(project => !ids.has(project.id)).map(project => project.id);

        if (removed.length > 0 && this.directory.snapshot === snapshot) {
          this.onItemDelete.execute(resourceKeyList(removed));
        }
      }

      if (this.directory.snapshot === snapshot && ((snapshot.current && snapshot.result !== previous?.result) || changed)) {
        this.onDataUpdate.execute();
      }
    });
  }

  directoryLoader(active: () => boolean = () => true): ILoadableState {
    const directory = this.directory;
    const snapshot = () => (active() ? this.snapshot : null);
    const failure = (current: ReturnType<typeof snapshot>): unknown => {
      if (current?.result._tag === 'Failure' && !current.result.waiting && !current.needsRefresh && !Cause.hasInterruptsOnly(current.result.cause)) {
        return Cause.squash(current.result.cause);
      }

      return undefined;
    };

    const read = async (refresh: boolean) => {
      if (active()) {
        await directory.captureInventory(refresh).run();
      }
    };

    return {
      get exception() {
        const current = snapshot();
        const cause = failure(current);

        if (cause === undefined || isProjectAccessDenied(cause)) {
          return null;
        }

        const retry = directory.captureInventory(true);

        return new LoadingError(
          () => {
            if (retry.isCurrent() && snapshot() === current) {
              void retry.run().catch(() => {});
            }
          },
          undefined,
          { cause },
        );
      },
      isError() {
        const cause = failure(snapshot());
        return cause !== undefined && !isProjectAccessDenied(cause);
      },
      isLoaded() {
        const current = snapshot();
        return !active() || (current !== null && (current.acceptedRevision >= 0 || isProjectAccessDenied(failure(current))));
      },
      isLoading: () => snapshot()?.result.waiting === true,
      isOutdated: () => active() && (snapshot()?.needsRefresh ?? true),
      load: () => read(false),
      reload: () => read(true),
    };
  }

  private notifyDirectoryChange(): void {
    runInAction(() => this.directoryVersion.set(this.directoryVersion.get() + 1));
  }

  captureRemoval(projectId: string, holdDisplay: boolean, event: object): ReturnType<ProjectDirectoryBootstrap['captureRemoval']> {
    return this.directory.captureRemoval(projectId, holdDisplay, event);
  }

  recordProjectEvent(projectId: string, kind: 'Added' | 'Updated', event: object): void {
    this.directory.recordEvent(projectId, kind, event);
    this.onDataOutdated.execute(kind === 'Added' ? this.keys : [projectId]);
  }

  clear(): void {
    this.directory.clearSnapshot();
  }

  markOutdated(projectIds: readonly string[] = this.keys): void {
    this.directory.invalidate();
    this.onDataOutdated.execute(projectIds);
  }

  isOutdated(): boolean {
    return this.snapshot?.needsRefresh ?? true;
  }

  isLoading(): boolean {
    return this.snapshot?.result.waiting === true;
  }

  getNameWithoutExtension(projectId: string, resourceTypeId: string, fileName: string): string {
    return getNameWithoutExtension(this.get(projectId), resourceTypeId, fileName);
  }

  getNameWithExtension(projectId: string, resourceTypeId: string, fileName: string): string {
    const project = this.get(projectId);

    if (project) {
      const resourceType = this.getResourceType(project, resourceTypeId);

      if (resourceType?.fileExtensions.length) {
        return createResourceOfType(resourceType, fileName);
      }
    }

    return fileName;
  }

  getUserProject(userId: string): ProjectInfo | undefined {
    return this.get(`u_${userId}`);
  }

  isProjectShared(projectId: string | null): boolean {
    if (projectId === null) {
      return false;
    }

    const project = this.get(projectId);

    if (!project) {
      return false;
    }

    return isSharedProject(project);
  }

  getResourceType(project: ProjectInfo, resourceTypeId: string): ProjectInfoResourceType | undefined {
    const resourceType = project.resourceTypes.find(type => type.id === resourceTypeId);

    return resourceType;
  }
}

export function getNameWithoutExtension(project: ProjectInfo | undefined, resourceTypeId: string, fileName: string): string {
  const resourceType = project?.resourceTypes.find(type => type.id === resourceTypeId);
  const extension = resourceType?.fileExtensions.find(ext => fileName.toLowerCase().endsWith(`.${ext}`));

  return extension === undefined ? fileName : fileName.slice(0, -extension.length - 1);
}

type SortableProject = Pick<ProjectInfo, 'id' | 'name' | 'global' | 'shared'>;

export function projectInfoSortByName(a: SortableProject, b: SortableProject): number {
  if (a.id === b.id) {
    return 0;
  }

  if (a.global !== b.global) {
    return +a.global - +b.global;
  }

  if (a.shared !== b.shared) {
    return +a.shared - +b.shared;
  }

  return a.name.localeCompare(b.name);
}

export function isGlobalProject(obj?: ProjectInfo): obj is ProjectInfo {
  return obj?.global === true;
}

export function isSharedProject(obj?: ProjectInfo): obj is ProjectInfo {
  return obj?.shared === true;
}
