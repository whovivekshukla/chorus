import { readFile, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExecutionState } from '../types.js';

export class JsonStateStore {
  private filePath: string;

  constructor(chorusDir: string) {
    this.filePath = join(chorusDir, 'state.json');
  }

  async exists(): Promise<boolean> {
    try {
      await access(this.filePath);
      return true;
    } catch {
      return false;
    }
  }

  async load(): Promise<ExecutionState> {
    const raw = await readFile(this.filePath, 'utf-8');
    return JSON.parse(raw) as ExecutionState;
  }

  async save(state: ExecutionState): Promise<void> {
    state.updatedAt = new Date().toISOString();
    await writeFile(this.filePath, JSON.stringify(state, null, 2), 'utf-8');
  }
}
