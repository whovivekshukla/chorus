import React, { useState, useCallback } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import TextInput from 'ink-text-input';
import Spinner from 'ink-spinner';
import {
  Planner,
  WorkspaceManager,
  JsonStateStore,
  DagExecutor,
  Supervisor,
  ClaudeCodeAdapter,
  CodexAdapter,
  buildGraph,
  validateGraph,
} from '../core/index.js';
import type { AgentType, SessionConfig, ClarificationResult, PlanResult, Task, AgentStreamEvent } from '../core/index.js';
import { v4 as uuid } from 'uuid';
import { join } from 'node:path';
import { TaskList } from '../components/TaskList.js';

type Phase =
  | 'prompt'
  | 'clarifying'
  | 'answering'
  | 'planning'
  | 'reviewing'
  | 'executing'
  | 'merging'
  | 'done'
  | 'error';

interface CreateProps {
  agent: AgentType;
  concurrency: number;
}

export function Create({ agent, concurrency }: CreateProps) {
  const { exit } = useApp();
  const [phase, setPhase] = useState<Phase>('prompt');
  const [userPrompt, setUserPrompt] = useState('');
  const [submittedPrompt, setSubmittedPrompt] = useState('');
  const [clarification, setClarification] = useState<ClarificationResult | null>(null);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [currentAnswer, setCurrentAnswer] = useState('');
  const [plan, setPlan] = useState<PlanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<SessionConfig | null>(null);
  const [executionState, setExecutionState] = useState<{
    tasks: Task[];
    status: string;
  } | null>(null);
  const [mergeResult, setMergeResult] = useState<{ merged: string[]; conflicts: string[] } | null>(null);
  const [taskLogs, setTaskLogs] = useState<Map<string, string[]>>(new Map());

  const getConfig = useCallback(
    (): SessionConfig => ({
      defaultAgent: agent,
      maxConcurrency: concurrency,
      projectDir: process.cwd(),
      chorusDir: join(process.cwd(), '.chorus'),
      claudePath: 'claude',
      codexPath: 'codex',
    }),
    [agent, concurrency],
  );

  const handlePromptSubmit = useCallback(
    async (value: string) => {
      setSubmittedPrompt(value);
      setPhase('clarifying');
      const cfg = getConfig();
      setConfig(cfg);

      try {
        const workspace = new WorkspaceManager(cfg);
        await workspace.initChorusDir();

        const planner = new Planner(cfg);
        const result = await planner.generateClarifications(value);
        setClarification(result);
        setCurrentQuestionIndex(0);
        setPhase('answering');
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        setPhase('error');
      }
    },
    [getConfig],
  );

  const handleAnswerSubmit = useCallback(
    async (value: string) => {
      if (!clarification) return;

      const updated = {
        ...clarification,
        answers: [...clarification.answers, value],
      };
      setClarification(updated);
      setCurrentAnswer('');

      if (currentQuestionIndex + 1 < clarification.questions.length) {
        setCurrentQuestionIndex(currentQuestionIndex + 1);
      } else {
        setPhase('planning');
        try {
          const planner = new Planner(config!);
          const planResult = await planner.generatePlan(submittedPrompt, updated);
          setPlan(planResult);
          setPhase('reviewing');
        } catch (err) {
          setError(err instanceof Error ? err.message : String(err));
          setPhase('error');
        }
      }
    },
    [clarification, currentQuestionIndex, config, submittedPrompt],
  );

  const handleApprove = useCallback(async () => {
    if (!plan || !config) return;
    setPhase('executing');

    try {
      const tasks: Task[] = plan.tasks.map((t) => ({
        ...t,
        status: 'pending' as const,
        retries: 0,
        maxRetries: 1,
      }));

      const store = new JsonStateStore(config.chorusDir);
      await store.save({
        sessionId: uuid(),
        projectName: submittedPrompt.slice(0, 50),
        userPrompt: submittedPrompt,
        clarificationAnswers: Object.fromEntries(
          (clarification?.questions ?? []).map((q, i) => [q, clarification?.answers[i] ?? '']),
        ),
        graph: { tasks },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        status: 'executing',
      });

      const graph = buildGraph(tasks);
      const validation = validateGraph(graph);
      if (!validation.valid) {
        setError(`Invalid task graph: ${validation.errors.join(', ')}`);
        setPhase('error');
        return;
      }

      const adapters = [new ClaudeCodeAdapter(), new CodexAdapter()];
      const executor = new DagExecutor(graph, config, adapters);

      // Capture per-task logs
      executor.on('task:output', (task: Task, event: AgentStreamEvent) => {
        if (event.type === 'stdout' || event.type === 'stderr') {
          setTaskLogs((prev) => {
            const next = new Map(prev);
            const lines = next.get(task.id) ?? [];
            lines.push(event.data);
            next.set(task.id, lines);
            return next;
          });
        }
      });

      executor.on('task:running', (task: Task) => {
        setExecutionState({
          tasks: Array.from(graph.tasks.values()),
          status: `Running: ${task.title}`,
        });
      });

      executor.on('task:completed', () => {
        setExecutionState({
          tasks: Array.from(graph.tasks.values()),
          status: 'Running...',
        });
      });

      executor.on('task:failed', (task: Task, err: Error) => {
        setExecutionState({
          tasks: Array.from(graph.tasks.values()),
          status: `Failed: ${task.title} — ${err.message}`,
        });
      });

      await new Promise<void>((resolve, reject) => {
        executor.on('execution:complete', resolve);
        executor.on('execution:failed', reject);
        executor.execute();
      });

      setPhase('merging');
      const supervisor = new Supervisor(config);
      const result = await supervisor.merge(graph, config.projectDir);
      setMergeResult(result);

      const state = await store.load();
      state.status = 'completed';
      await store.save(state);

      setPhase('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    }
  }, [plan, config, submittedPrompt, clarification]);

  useInput(
    (input) => {
      if (phase === 'reviewing' && (input === 'y' || input === 'Y')) {
        handleApprove();
      } else if (phase === 'reviewing' && (input === 'n' || input === 'N')) {
        setPhase('prompt');
        setPlan(null);
      } else if (phase === 'done' || phase === 'error') {
        exit();
      }
    },
    { isActive: phase === 'reviewing' || phase === 'done' || phase === 'error' },
  );

  // Phases that have been passed — used to decide what history to show
  const pastPrompt = submittedPrompt !== '';
  const pastClarification = clarification !== null && clarification.answers.length > 0;

  return (
    <Box flexDirection="column" padding={1}>
      <Text bold color="cyan">
        {'♪ Chorus'}
      </Text>
      <Text dimColor>AI Agent Orchestrator</Text>

      <Box marginTop={1} flexDirection="column">
        {/* ── History: submitted prompt ── */}
        {pastPrompt && phase !== 'prompt' && (
          <Box marginBottom={1} flexDirection="column">
            <Text dimColor>What do you want to build?</Text>
            <Text color="green"> {'>'} {submittedPrompt}</Text>
          </Box>
        )}

        {/* ── History: answered questions ── */}
        {pastClarification && phase !== 'answering' && clarification && (
          <Box marginBottom={1} flexDirection="column">
            {clarification.questions.map((q, i) => (
              <Box key={i} flexDirection="column">
                <Text dimColor>Q{i + 1}: {q}</Text>
                {clarification.answers[i] != null && (
                  <Text color="green"> {'>'} {clarification.answers[i]}</Text>
                )}
              </Box>
            ))}
          </Box>
        )}

        {/* ── Active: prompt input ── */}
        {phase === 'prompt' && (
          <Box flexDirection="column">
            <Text>What do you want to build?</Text>
            <Box marginTop={1}>
              <Text color="green">{' > '}</Text>
              <TextInput value={userPrompt} onChange={setUserPrompt} onSubmit={handlePromptSubmit} />
            </Box>
          </Box>
        )}

        {/* ── Active: generating questions ── */}
        {phase === 'clarifying' && (
          <Box>
            <Text><Spinner type="dots" /> Generating questions...</Text>
          </Box>
        )}

        {/* ── Active: answering questions ── */}
        {phase === 'answering' && clarification && (
          <Box flexDirection="column">
            {/* Show already-answered questions */}
            {clarification.questions.slice(0, currentQuestionIndex).map((q, i) => (
              <Box key={i} flexDirection="column">
                <Text dimColor>Q{i + 1}: {q}</Text>
                <Text color="green"> {'>'} {clarification.answers[i]}</Text>
              </Box>
            ))}

            {/* Current question */}
            <Box marginTop={currentQuestionIndex > 0 ? 1 : 0} flexDirection="column">
              <Text>
                Q{currentQuestionIndex + 1}/{clarification.questions.length}:{' '}
                <Text bold>{clarification.questions[currentQuestionIndex]}</Text>
              </Text>
              <Box marginTop={1}>
                <Text color="green">{' > '}</Text>
                <TextInput value={currentAnswer} onChange={setCurrentAnswer} onSubmit={handleAnswerSubmit} />
              </Box>
            </Box>
          </Box>
        )}

        {/* ── Active: planning ── */}
        {phase === 'planning' && (
          <Box>
            <Text><Spinner type="dots" /> Planning your project...</Text>
          </Box>
        )}

        {/* ── Active: reviewing plan ── */}
        {phase === 'reviewing' && plan && (
          <Box flexDirection="column">
            <Text bold>Project Plan</Text>
            <Text dimColor>{plan.summary}</Text>
            <Box marginTop={1} flexDirection="column">
              {plan.tasks.map((t, i) => (
                <Text key={t.id}>
                  {`  ${i + 1}. `}
                  <Text bold>{t.title}</Text>
                  <Text dimColor>{` (${t.agent})`}</Text>
                  {t.dependsOn.length > 0 && (
                    <Text dimColor>{` depends on: ${t.dependsOn.join(', ')}`}</Text>
                  )}
                </Text>
              ))}
            </Box>
            <Box marginTop={1}>
              <Text>
                Approve this plan? <Text bold color="green">[y]</Text> /{' '}
                <Text bold color="red">[n]</Text>
              </Text>
            </Box>
          </Box>
        )}

        {/* ── Active: executing ── */}
        {phase === 'executing' && executionState && (
          <Box flexDirection="column">
            <Text bold>Building your project...</Text>
            <Box marginTop={1}>
              <TaskList
                tasks={executionState.tasks}
                taskLogs={taskLogs}
                interactive={true}
              />
            </Box>
            <Text dimColor>{executionState.status}</Text>
          </Box>
        )}

        {phase === 'executing' && !executionState && (
          <Box>
            <Text><Spinner type="dots" /> Starting agents...</Text>
          </Box>
        )}

        {/* ── Active: merging ── */}
        {phase === 'merging' && (
          <Box>
            <Text><Spinner type="dots" /> Merging outputs...</Text>
          </Box>
        )}

        {/* ── Done ── */}
        {phase === 'done' && mergeResult && (
          <Box flexDirection="column">
            <Text bold color="green">Build complete!</Text>
            <Text>{mergeResult.merged.length} files generated</Text>
            {mergeResult.conflicts.length > 0 && (
              <Text color="yellow">
                {mergeResult.conflicts.length} files had conflicts (resolved with fallback)
              </Text>
            )}
            {executionState && (
              <Box marginTop={1}>
                <TaskList
                  tasks={executionState.tasks}
                  taskLogs={taskLogs}
                  interactive={true}
                />
              </Box>
            )}
            <Text dimColor>Press any key to exit</Text>
          </Box>
        )}

        {/* ── Error ── */}
        {phase === 'error' && (
          <Box flexDirection="column">
            <Text color="red">Error: {error}</Text>
            {executionState && (
              <Box marginTop={1}>
                <TaskList
                  tasks={executionState.tasks}
                  taskLogs={taskLogs}
                  interactive={true}
                />
              </Box>
            )}
            <Text dimColor>Press any key to exit</Text>
          </Box>
        )}
      </Box>
    </Box>
  );
}
