import React, { useState, useEffect } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import Spinner from 'ink-spinner';
import { JsonStateStore, deserializeGraph } from '../core/index.js';
import type { Task } from '../core/index.js';
import { join } from 'node:path';
import { TaskList } from '../components/TaskList.js';

export function Status() {
  const { exit } = useApp();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sessionStatus, setSessionStatus] = useState('');
  const [projectName, setProjectName] = useState('');

  useInput(() => exit());

  useEffect(() => {
    const run = async () => {
      const chorusDir = join(process.cwd(), '.chorus');
      const store = new JsonStateStore(chorusDir);

      if (!(await store.exists())) {
        setError('No Chorus session found in this directory.');
        setLoading(false);
        return;
      }

      const state = await store.load();
      const graph = deserializeGraph(state.graph);

      setTasks(Array.from(graph.tasks.values()));
      setSessionStatus(state.status);
      setProjectName(state.projectName);
      setLoading(false);
    };

    run().catch((err) => {
      setError(err instanceof Error ? err.message : String(err));
      setLoading(false);
    });
  }, []);

  const completed = tasks.filter((t) => t.status === 'completed' || t.status === 'merged').length;
  const failed = tasks.filter((t) => t.status === 'failed').length;
  const progress = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;

  return (
    <Box flexDirection="column" padding={1}>
      <Text bold color="cyan">{'♪ Chorus — Status'}</Text>

      {loading && (
        <Box marginTop={1}>
          <Text><Spinner type="dots" /> Loading...</Text>
        </Box>
      )}

      {error && (
        <Box marginTop={1}>
          <Text color="red">{error}</Text>
        </Box>
      )}

      {!loading && !error && (
        <Box marginTop={1} flexDirection="column">
          <Text>Project: <Text bold>{projectName}</Text></Text>
          <Text>Session status: <Text bold>{sessionStatus}</Text></Text>
          <Text>Progress: <Text bold>{progress}%</Text> ({completed}/{tasks.length} tasks done{failed > 0 ? `, ${failed} failed` : ''})</Text>

          <Box marginTop={1} flexDirection="column">
            <TaskList tasks={tasks} />
          </Box>
        </Box>
      )}

      <Box marginTop={1}>
        <Text dimColor>Press any key to exit</Text>
      </Box>
    </Box>
  );
}
