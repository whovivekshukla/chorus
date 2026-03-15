import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { SessionConfig, AgentType } from '../types.js';

/**
 * Spawns a CLI agent in print/exec mode to get a text response.
 * Used by the planner and supervisor for "thinking" tasks
 * where we need structured output, not file editing.
 * Prompt is always piped via stdin to avoid arg length issues.
 */
export async function queryAgent(
  prompt: string,
  config: SessionConfig,
  agent: AgentType = 'claude-code',
): Promise<string> {
  const bin = agent === 'claude-code' ? config.claudePath : config.codexPath;

  const args =
    agent === 'claude-code'
      ? ['--print', '--output-format', 'text', '--max-turns', '5', '-']
      : ['exec', '-'];

  const child = spawn(bin, args, {
    cwd: process.cwd(),
    env: {
      ...process.env,
      ...(config.anthropicApiKey ? { ANTHROPIC_API_KEY: config.anthropicApiKey } : {}),
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  // Write prompt to stdin and close it
  child.stdin!.write(prompt);
  child.stdin!.end();

  const lines: string[] = [];
  const stderrLines: string[] = [];

  const rl = createInterface({ input: child.stdout! });
  rl.on('line', (line) => lines.push(line));

  const rlErr = createInterface({ input: child.stderr! });
  rlErr.on('line', (line) => stderrLines.push(line));

  await new Promise<void>((resolve, reject) => {
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Agent exited with code ${code}: ${stderrLines.join('\n')}`));
    });
    child.on('error', reject);
  });

  return lines.join('\n');
}
