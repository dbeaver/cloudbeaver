/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ContainerInspection, ServiceInspection } from './container.js';

/**
 * Formats a `ContainerInspection` snapshot into a Mermaid `flowchart LR` graph
 * with `preload` / `main` stages, dependency edges, override tags, and startup timings.
 *
 * Pure and tree-shakeable — adds zero runtime overhead when unused.
 */
export function formatInspectionMermaid(inspection: ContainerInspection): string {
  const lines: string[] = ['flowchart LR'];
  const idMap = new Map<string, string>();

  const getNodeId = (name: string): string => {
    const existing = idMap.get(name);

    if (existing !== undefined) {
      return existing;
    }

    const sanitized = `n${idMap.size}_${name.replace(/[^a-zA-Z0-9_]/g, '_')}`;
    idMap.set(name, sanitized);

    return sanitized;
  };

  const formatLabel = (svc: ServiceInspection): string => {
    const parts: string[] = [svc.name];

    if (svc.overridden) {
      parts.push('override');
    }

    if (svc.timings.loadMs !== undefined) {
      parts.push(`load ${svc.timings.loadMs.toFixed(1)}ms`);
    } else if (svc.timings.registerMs !== undefined) {
      parts.push(`reg ${svc.timings.registerMs.toFixed(1)}ms`);
    } else {
      parts.push(`${svc.timings.constructMs.toFixed(2)}ms`);
    }

    return parts.join(' | ').replace(/"/g, "'");
  };

  const preloadServices = inspection.services.filter(s => s.stage === 'preload');
  const mainServices = inspection.services.filter(s => s.stage === 'main');

  if (preloadServices.length > 0) {
    lines.push('  subgraph preload["Stage: preload"]');

    for (const svc of preloadServices) {
      lines.push(`    ${getNodeId(svc.name)}["${formatLabel(svc)}"]`);
    }

    lines.push('  end');
  }

  if (mainServices.length > 0) {
    lines.push('  subgraph main["Stage: main"]');

    for (const svc of mainServices) {
      lines.push(`    ${getNodeId(svc.name)}["${formatLabel(svc)}"]`);
    }

    lines.push('  end');
  }

  for (const [multiId, count] of Object.entries(inspection.multiServices)) {
    lines.push(`  ${getNodeId(multiId)}[["${multiId} (${count})"]]`);
  }

  for (const svc of inspection.services) {
    const fromId = getNodeId(svc.name);

    for (const dep of svc.dependencies) {
      const toId = getNodeId(dep);
      lines.push(`  ${fromId} --> ${toId}`);
    }
  }

  return lines.join('\n');
}
