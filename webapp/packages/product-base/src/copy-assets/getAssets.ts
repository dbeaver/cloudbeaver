/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import fs from 'node:fs';
import path from 'node:path';

import { scanProductDependencies } from './scanCloudbeaverDeps.js';

export function getAssets(packagePath?: string): string[] {
  return getProductAssets(packagePath).publicDirectories;
}

export function getProductAssets(packagePath = path.join(process.cwd(), 'package.json')): {
  publicDirectories: string[];
  platformIconModules: string[];
} {
  const { directories, platformIconModules } = scanProductDependencies(packagePath);
  const publicDirectories = directories
    .reverse()
    .map(directory => path.join(directory, 'public'))
    .filter(directory => fs.existsSync(directory));

  return { publicDirectories, platformIconModules };
}
