import React, { useState, useEffect } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import Spinner from 'ink-spinner';
import {
  JsonStateStore,
  DagExecutor,
  Supervisor,
  ClaudeCodeAdapter,
  CodexAdapter,
  deserializeGraph,
  serializeGraph,
} from '../core/index.js';
import type { AgentType, SessionConfig, Task } from '../core/index.js';
import { join } from 'node:path';
import { TaskList } from '../components/TaskList.js';

interface ResumeProps {
  agent: AgentType;
  concurrency: number;
}

export function Resume({ agent, concurrency }: ResumeProps) {
  const { exit } = useApp();
  const [phase, setPhase] = useState<'loading' | 'executing' | 'merging' | 'done' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [mergeResult, setMergeResult] = useState<{ merged: string[]; conflicts: string[] } | null>(null);

  useInput(() => {
    if (phase === 'done' || phase === 'error') exit();
  }, { isActive: phase === 'done' || phase === 'error' });

  useEffect(() => {
    const run = async () => {
      const config: SessionConfig = {
        defaultAgent: agent,
        maxConcurrency: concurrency,
        projectDir: process.cwd(),
        chorusDir: join(process.cwd(), '.chorus'),
        claudePath: 'claude',
        codexPath: 'codex',
      };

      const store = new JsonStateStore(config.chorusDir);

      if (!(await store.exists())) {
        setError('No Chorus session found. Run "chorus create" first.');
        setPhase('error');
        return;
      }

      const state = await store.load();

      if (state.status === 'completed') {
        setError('Session is already completed. Nothing to resume.');
        setPhase('error');
        return;
      }

      const graph = deserializeGraph(state.graph);

      // Reset any stale "running" tasks back to "pending"
      for (const task of graph.tasks.values()) {
        if (task.status === 'running') {
          task.status = 'pending';
        }
      }

      if (state.status === 'executing' || state.status === 'planning') {
        setPhase('executing');
        setTasks(Array.from(graph.tasks.values()));

        const adapters = [new ClaudeCodeAdapter(), new CodexAdapter()];
        const executor = new DagExecutor(graph, config, adapters);

        executor.on('task:running', () => setTasks([...graph.tasks.values()]));
        executor.on('task:completed', () => setTasks([...graph.tasks.values()]));
        executor.on('task:failed', () => setTasks([...graph.tasks.values()]));

        try {
          await new Promise<void>((resolve, reject) => {
            executor.on('execution:complete', resolve);
            executor.on('execution:failed', reject);
            executor.execute();
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          setPhase('error');
          return;
        }
      }

      // Merge phase
      setPhase('merging');
      const supervisor = new Supervisor(config);
      const result = await supervisor.merge(graph, config.projectDir);
      setMergeResult(result);

      state.graph = serializeGraph(graph);
      state.status = 'completed';
      await store.save(state);

      setPhase('done');
    };

    run().catch((err) => {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    });
  }, [agent, concurrency]);

  return (
    <Box flexDirection="column" padding={1}>
      <Text bold color="cyan">{'♪ Chorus — Resume'}</Text>
      <Box marginTop={1} flexDirection="column">
        {phase === 'loading' && (
          <Text><Spinner type="dots" /> Loading session...</Text>
        )}
        {phase === 'executing' && (
          <Box flexDirection="column">
            <Text bold>Resuming build...</Text>
            <TaskList tasks={tasks} />
          </Box>
        )}
        {phase === 'merging' && (
          <Text><Spinner type="dots" /> Merging outputs...</Text>
        )}
        {phase === 'done' && mergeResult && (
          <Box flexDirection="column">
            <Text bold color="green">Resume complete!</Text>
            <Text>{mergeResult.merged.length} files generated</Text>
            <Text dimColor>Press any key to exit</Text>
          </Box>
        )}
        {phase === 'error' && (
          <Box flexDirection="column">
            <Text color="red">Error: {error}</Text>
            <Text dimColor>Press any key to exit</Text>
          </Box>
        )}
      </Box>
    </Box>
  );
}
