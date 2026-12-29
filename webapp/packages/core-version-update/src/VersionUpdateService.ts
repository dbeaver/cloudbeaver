/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { computed, makeObservable, observable } from 'mobx';

import { injectable } from '@cloudbeaver/core-di';
import { type IVersion, VersionResource, VersionService } from '@cloudbeaver/core-version';

interface IInstructionProps {
  version: IVersion;
  link: string | null;
  containerId?: string;
  className?: string;
}

export type InstructionComponent = React.FunctionComponent<IInstructionProps>;

@injectable(() => [VersionService, VersionResource])
export class VersionUpdateService {
  generalInstructionsGetter: (() => React.FC) | null = null;
  versionInstructionGetter: (() => InstructionComponent) | null;
  instructionLink: string | null;
  releaseNotesLink: string | null;

  get currentVersion(): string {
    return this.versionService.getProductVersion(true).backendVersion;
  }

  get newVersionAvailable(): boolean {
    if (!this.currentVersion || !this.versionResource.latest) {
      return false;
    }

    return this.versionService.compareVersions(this.versionResource.latest.number, this.currentVersion) === 1;
  }

  get availableVersions(): IVersion[] {
    return this.versionResource.values
      .filter(version => this.versionService.greaterOrEqual(version.number, this.currentVersion))
      .sort((a, b) => this.versionService.compareVersions(b.number, a.number));
  }

  get latestPatch(): IVersion | undefined {
    const latest = this.versionResource.latest;

    if (!latest) {
      return undefined;
    }

    // Keep older outstanding patches, but never advertise releases beyond the feed's latest version.
    return this.availableVersions.find(
      version =>
        this.versionService.isPatch(version.number) &&
        this.versionService.compareVersions(version.number, this.currentVersion) > 0 &&
        this.versionService.greaterOrEqual(latest.number, version.number),
    );
  }

  constructor(
    private readonly versionService: VersionService,
    private readonly versionResource: VersionResource,
  ) {
    this.versionInstructionGetter = null;
    this.instructionLink = null;
    this.releaseNotesLink = null;

    makeObservable(this, {
      currentVersion: computed,
      newVersionAvailable: computed,
      availableVersions: computed,
      latestPatch: computed,
      instructionLink: observable.ref,
      releaseNotesLink: observable.ref,
    });
  }

  registerInstructionLink(link: string): void {
    this.instructionLink = link;
  }

  registerReleaseNotesLink(link: string): void {
    this.releaseNotesLink = link;
  }

  registerVersionInstruction(componentGetter: () => InstructionComponent): void {
    this.versionInstructionGetter = componentGetter;
  }

  registerGeneralInstruction(componentGetter: (() => React.FC) | null): void {
    this.generalInstructionsGetter = componentGetter;
  }
}
