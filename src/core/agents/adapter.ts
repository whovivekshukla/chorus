import { createInterface } from 'node:readline';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import type { AgentStreamEvent } from '../types.js';

const MAX_BUFFER_LINES = 200;

export class OutputBuffer {
  private lines: string[] = [];

  push(line: string): void {
    this.lines.push(line);
    if (this.lines.length > MAX_BUFFER_LINES) {
      this.lines.shift();
    }
  }

  toString(): string {
    return this.lines.join('\n');
  }
}

export function streamOutput(
  stream: Readable,
  type: 'stdout' | 'stderr',
  buffer: OutputBuffer,
  onEvent: (event: AgentStreamEvent) => void,
): Promise<void> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: stream });
    rl.on('line', (line) => {
      buffer.push(line);
      onEvent({
        type,
        data: line,
        timestamp: Date.now(),
      });
    });
    rl.on('close', resolve);
  });
}

export async function writeLog(
  logsDir: string,
  taskId: string,
  stream: 'stdout' | 'stderr',
  data: string,
): Promise<void> {
  const logPath = join(logsDir, `${taskId}.${stream}.log`);
  await appendFile(logPath, data + '\n', 'utf-8');
}
