import { mkdir, readdir, cp } from 'node:fs/promises';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import type { SessionConfig } from '../types.js';

export class WorkspaceManager {
  private config: SessionConfig;

  constructor(config: SessionConfig) {
    this.config = config;
  }

  get chorusDir(): string {
    return this.config.chorusDir;
  }

  get workspacesDir(): string {
    return join(this.config.chorusDir, 'workspaces');
  }

  get logsDir(): string {
    return join(this.config.chorusDir, 'logs');
  }

  async initChorusDir(): Promise<void> {
    await mkdir(this.config.chorusDir, { recursive: true });
    await mkdir(this.workspacesDir, { recursive: true });
    await mkdir(this.logsDir, { recursive: true });
  }

  async createTaskWorkspace(taskId: string): Promise<string> {
    const taskDir = join(this.workspacesDir, taskId);
    await mkdir(taskDir, { recursive: true });
    // Init a git repo so CLI agents (codex, claude) trust the directory
    try {
      execSync('git init', { cwd: taskDir, stdio: 'ignore' });
    } catch {
      // Non-fatal — some agents may work without it
    }
    return taskDir;
  }

  async copyProjectScaffold(taskId: string, sourceDir: string): Promise<void> {
    const taskDir = join(this.workspacesDir, taskId);
    await mkdir(taskDir, { recursive: true });

    // Copy source files, excluding .chorus/ and node_modules/
    const entries = await readdir(sourceDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === '.chorus' || entry.name === 'node_modules') continue;
      const src = join(sourceDir, entry.name);
      const dest = join(taskDir, entry.name);
      await cp(src, dest, { recursive: true });
    }
  }

  getTaskWorkDir(taskId: string): string {
    return join(this.workspacesDir, taskId);
  }

  async snapshotFileList(dir: string): Promise<string[]> {
    const files: string[] = [];
    await this.walkDir(dir, dir, files);
    return files;
  }

  private async walkDir(base: string, current: string, files: string[]): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(current, entry.name);
      const relative = full.slice(base.length + 1);
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      if (entry.isDirectory()) {
        await this.walkDir(base, full, files);
      } else {
        files.push(relative);
      }
    }
  }
}
