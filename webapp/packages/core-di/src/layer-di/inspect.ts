/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import type { ContainerInspection, ServiceInspection } from './container.js';

/**
 * Formats `container.inspect()` as text, one service per line.
 */
export function formatInspection(inspection: ContainerInspection): string {
  const startTiming = inspection.totalStartMs !== undefined ? ` start=${inspection.totalStartMs.toFixed(2)}ms` : '';
  const lines: string[] = [
    `Container [${inspection.status}] gen=${inspection.generation} construct=${inspection.totalConstructMs.toFixed(2)}ms${startTiming}`,
  ];

  for (const svc of inspection.services) {
    const deps = svc.dependencies.length > 0 ? ` -> [${svc.dependencies.join(', ')}]` : '';
    const overrideTag = svc.overridden ? ' (overridden)' : '';
    const timings = [`construct=${svc.timings.constructMs.toFixed(2)}ms`];

    if (svc.timings.registerMs !== undefined) {
      timings.push(`reg=${svc.timings.registerMs.toFixed(2)}ms`);
    }

    if (svc.timings.loadMs !== undefined) {
      timings.push(`load=${svc.timings.loadMs.toFixed(2)}ms`);
    }

    if (svc.timings.startMs !== undefined) {
      timings.push(`start=${svc.timings.startMs.toFixed(2)}ms`);
    }

    lines.push(`  [${svc.stage}] ${svc.name}${overrideTag}${deps} (${timings.join(', ')})`);
  }

  const multiEntries = Object.entries(inspection.multiServices);

  if (multiEntries.length > 0) {
    lines.push(`  Multi-services: ${multiEntries.map(([id, count]) => `${id}(${count})`).join(', ')}`);
  }

  return lines.join('\n');
}

/**
 * Formats `container.inspect()` as a Mermaid flowchart: one subgraph per stage, an edge per dependency.
 */
export function formatInspectionMermaid(inspection: ContainerInspection): string {
  const lines: string[] = ['flowchart LR'];
  const idMap = new Map<string, string>();

  const getNodeId = (name: string): string => {
    let id = idMap.get(name);

    if (id === undefined) {
      id = `n${idMap.size}_${name.replace(/[^a-zA-Z0-9_]/g, '_')}`;
      idMap.set(name, id);
    }

    return id;
  };

  for (const stage of ['preload', 'main'] as const) {
    const services = inspection.services.filter(svc => svc.stage === stage);

    if (services.length === 0) {
      continue;
    }

    lines.push(`  subgraph ${stage}["Stage: ${stage}"]`);

    for (const svc of services) {
      lines.push(`    ${getNodeId(svc.name)}["${formatMermaidLabel(svc)}"]`);
    }

    lines.push('  end');
  }

  for (const [multiId, count] of Object.entries(inspection.multiServices)) {
    lines.push(`  ${getNodeId(multiId)}[["${multiId} (${count})"]]`);
  }

  for (const svc of inspection.services) {
    for (const dep of svc.dependencies) {
      lines.push(`  ${getNodeId(svc.name)} --> ${getNodeId(dep)}`);
    }
  }

  return lines.join('\n');
}

/** Shows one timing: `load` if the service has one, else `register`, else construction. */
function formatMermaidLabel(svc: ServiceInspection): string {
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
}
