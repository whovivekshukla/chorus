import { useState, useEffect, useRef } from 'react';
import {
  DagExecutor,
  ClaudeCodeAdapter,
  CodexAdapter,
} from '../core/index.js';
import type {
  TaskGraph,
  Task,
  SessionConfig,
  AgentStreamEvent,
} from '../core/index.js';

interface ExecutionHookState {
  tasks: Task[];
  logLines: string[];
  isRunning: boolean;
  isComplete: boolean;
  error: Error | null;
}

export function useExecution(
  graph: TaskGraph | null,
  config: SessionConfig | null,
): ExecutionHookState {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const executorRef = useRef<DagExecutor | null>(null);

  useEffect(() => {
    if (!graph || !config) return;

    const adapters = [new ClaudeCodeAdapter(), new CodexAdapter()];
    const executor = new DagExecutor(graph, config, adapters);
    executorRef.current = executor;

    const updateTasks = () => {
      setTasks(Array.from(graph.tasks.values()));
    };

    executor.on('task:ready', updateTasks);
    executor.on('task:running', updateTasks);
    executor.on('task:completed', updateTasks);
    executor.on('task:failed', updateTasks);

    executor.on('task:output', (_task: Task, event: AgentStreamEvent) => {
      if (event.type === 'stdout') {
        setLogLines((prev) => [...prev.slice(-199), event.data]);
      }
    });

    executor.on('execution:complete', () => {
      setIsRunning(false);
      setIsComplete(true);
      updateTasks();
    });

    executor.on('execution:failed', (err: Error) => {
      setIsRunning(false);
      setError(err);
      updateTasks();
    });

    setIsRunning(true);
    executor.execute();

    return () => {
      executor.abort();
    };
  }, [graph, config]);

  return { tasks, logLines, isRunning, isComplete, error };
}
