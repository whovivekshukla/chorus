import { readFile, writeFile, mkdir, cp } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import type { TaskGraph, SessionConfig } from '../types.js';
import { topologicalSort } from '../dag/graph.js';
import { queryAgent } from '../agents/query.js';
import { WorkspaceManager } from '../workspace/workspace.js';

const MERGE_PROMPT_PREFIX = `You are a code merge specialist. Two AI agents have both modified the same file as part of building a software project. Your job is to produce a merged version that incorporates the intent of both changes.

Rules:
1. Understand what each version is trying to accomplish based on the task descriptions.
2. Merge the changes so both features work together.
3. If there's a true conflict (mutually exclusive changes), prefer the version from the task that is more architecturally fundamental.
4. Return ONLY the merged file content. No explanation, no markdown fences, no commentary.

`;

export class Supervisor {
  private config: SessionConfig;
  private workspace: WorkspaceManager;

  constructor(config: SessionConfig) {
    this.config = config;
    this.workspace = new WorkspaceManager(config);
  }

  async merge(graph: TaskGraph, projectDir: string): Promise<{ merged: string[]; conflicts: string[] }> {
    const sortedIds = topologicalSort(graph);
    const fileOwners = new Map<string, { taskId: string; workDir: string }[]>();
    const mergedFiles: string[] = [];
    const conflictFiles: string[] = [];

    // Collect file ownership across all completed tasks
    for (const taskId of sortedIds) {
      const task = graph.tasks.get(taskId);
      if (!task || task.status !== 'completed' || !task.workDir) continue;

      const files = await this.workspace.snapshotFileList(task.workDir);
      for (const file of files) {
        if (!fileOwners.has(file)) {
          fileOwners.set(file, []);
        }
        fileOwners.get(file)!.push({ taskId, workDir: task.workDir });
      }
    }

    // Merge files into project directory
    for (const [file, owners] of fileOwners) {
      const destPath = join(projectDir, file);
      await mkdir(dirname(destPath), { recursive: true });

      if (owners.length === 1) {
        // Single owner — just copy
        const srcPath = join(owners[0].workDir, file);
        await cp(srcPath, destPath);
        mergedFiles.push(file);
      } else {
        // Multiple owners — need to merge via agent
        const resolved = await this.resolveConflict(file, owners, graph);
        if (resolved !== null) {
          await writeFile(destPath, resolved, 'utf-8');
          mergedFiles.push(file);
        } else {
          // Fallback: use the last task's version (topological order)
          const lastOwner = owners[owners.length - 1];
          await cp(join(lastOwner.workDir, file), destPath);
          conflictFiles.push(file);
        }
      }
    }

    await this.writePlanSummary(graph, projectDir, mergedFiles, conflictFiles);

    return { merged: mergedFiles, conflicts: conflictFiles };
  }

  private async resolveConflict(
    file: string,
    owners: { taskId: string; workDir: string }[],
    graph: TaskGraph,
  ): Promise<string | null> {
    if (this.isBinaryFile(file)) return null;

    try {
      const versions = await Promise.all(
        owners.map(async (owner) => {
          const content = await readFile(join(owner.workDir, file), 'utf-8');
          const task = graph.tasks.get(owner.taskId);
          return {
            taskTitle: task?.title ?? owner.taskId,
            taskDescription: task?.description ?? '',
            content,
          };
        }),
      );

      const versionText = versions
        .map(
          (v, i) =>
            `=== Version ${i + 1} (from task: ${v.taskTitle}) ===\nTask goal: ${v.taskDescription}\n\n${v.content}`,
        )
        .join('\n\n');

      const prompt = `${MERGE_PROMPT_PREFIX}File: ${file}\n\n${versionText}`;
      const result = await queryAgent(prompt, this.config, this.config.defaultAgent);

      return result.trim() || null;
    } catch {
      return null;
    }
  }

  private isBinaryFile(file: string): boolean {
    const binaryExts = ['.png', '.jpg', '.jpeg', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.eot', '.zip', '.tar', '.gz'];
    return binaryExts.some((ext) => file.endsWith(ext));
  }

  private async writePlanSummary(
    graph: TaskGraph,
    projectDir: string,
    mergedFiles: string[],
    conflictFiles: string[],
  ): Promise<void> {
    const lines: string[] = ['# Chorus Build Summary\n'];

    lines.push('## Tasks\n');
    for (const task of graph.tasks.values()) {
      const icon = task.status === 'completed' ? '[done]' : task.status === 'failed' ? '[fail]' : '[pending]';
      const duration = task.result ? `(${Math.round(task.result.durationMs / 1000)}s)` : '';
      lines.push(`- ${icon} **${task.title}** ${duration}`);
    }

    lines.push('\n## Files Generated\n');
    for (const file of mergedFiles) {
      lines.push(`- ${file}`);
    }

    if (conflictFiles.length > 0) {
      lines.push('\n## Conflicts (resolved with fallback)\n');
      for (const file of conflictFiles) {
        lines.push(`- [warning] ${file}`);
      }
    }

    const chorusDir = join(projectDir, '.chorus');
    await mkdir(chorusDir, { recursive: true });
    await writeFile(join(chorusDir, 'plan.md'), lines.join('\n'), 'utf-8');
  }
}
