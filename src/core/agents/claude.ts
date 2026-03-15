import { spawn } from 'node:child_process';
import type { AgentAdapter, AgentStreamEvent, Task, TaskResult, SessionConfig } from '../types.js';
import { OutputBuffer, streamOutput, writeLog } from './adapter.js';
import { WorkspaceManager } from '../workspace/workspace.js';

export class ClaudeCodeAdapter implements AgentAdapter {
  readonly name = 'claude-code' as const;

  async execute(
    task: Task,
    config: SessionConfig,
    onEvent: (event: AgentStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<TaskResult> {
    const workspace = new WorkspaceManager(config);
    const workDir = task.workDir ?? workspace.getTaskWorkDir(task.id);
    const startTime = Date.now();

    const filesBefore = await workspace.snapshotFileList(workDir).catch(() => [] as string[]);

    // Pass prompt via stdin to avoid shell arg length/escaping issues
    const child = spawn(config.claudePath, [
      '--print',
      '--output-format', 'text',
      '--max-turns', '25',
      '--allowedTools', 'Edit,Write,Bash(read_only=false),Read,Glob,Grep',
      '-',  // read prompt from stdin
    ], {
      cwd: workDir,
      signal,
      env: {
        ...process.env,
        ...(config.anthropicApiKey ? { ANTHROPIC_API_KEY: config.anthropicApiKey } : {}),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    // Write prompt to stdin and close it
    child.stdin!.write(task.description);
    child.stdin!.end();

    const stdoutBuf = new OutputBuffer();
    const stderrBuf = new OutputBuffer();

    const logsDir = workspace.logsDir;
    const wrappedOnEvent = (event: AgentStreamEvent) => {
      writeLog(logsDir, task.id, event.type as 'stdout' | 'stderr', event.data).catch(() => {});
      onEvent(event);
    };

    const stdoutDone = child.stdout ? streamOutput(child.stdout, 'stdout', stdoutBuf, wrappedOnEvent) : Promise.resolve();
    const stderrDone = child.stderr ? streamOutput(child.stderr, 'stderr', stderrBuf, wrappedOnEvent) : Promise.resolve();

    const exitCode = await new Promise<number>((resolve, reject) => {
      child.on('close', (code) => resolve(code ?? 1));
      child.on('error', reject);
    });

    await Promise.all([stdoutDone, stderrDone]);

    const filesAfter = await workspace.snapshotFileList(workDir).catch(() => [] as string[]);
    const filesChanged = filesAfter.filter((f) => !filesBefore.includes(f));

    onEvent({ type: 'exit', data: String(exitCode), timestamp: Date.now() });

    return {
      exitCode,
      stdout: stdoutBuf.toString(),
      stderr: stderrBuf.toString(),
      filesChanged,
      durationMs: Date.now() - startTime,
      completedAt: new Date().toISOString(),
    };
  }

  async checkAvailability(): Promise<boolean> {
    try {
      const child = spawn('claude', ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] });
      return new Promise((resolve) => {
        child.on('close', (code) => resolve(code === 0));
        child.on('error', () => resolve(false));
      });
    } catch {
      return false;
    }
  }
}
