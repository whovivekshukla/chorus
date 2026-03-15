export type AgentType = 'claude-code' | 'codex';

export type TaskStatus =
  | 'pending'
  | 'ready'
  | 'running'
  | 'completed'
  | 'failed'
  | 'merged';

export interface Task {
  id: string;
  title: string;
  description: string;
  dependsOn: string[];
  agent: AgentType;
  status: TaskStatus;
  workDir?: string;
  result?: TaskResult;
  retries: number;
  maxRetries: number;
}

export interface TaskResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  filesChanged: string[];
  durationMs: number;
  completedAt: string;
}

export interface TaskGraph {
  tasks: Map<string, Task>;
  adjacency: Map<string, string[]>;
}

export interface SerializedTaskGraph {
  tasks: Task[];
}

export type ExecutionStatus =
  | 'planning'
  | 'executing'
  | 'merging'
  | 'completed'
  | 'failed';

export interface ExecutionState {
  sessionId: string;
  projectName: string;
  userPrompt: string;
  clarificationAnswers?: Record<string, string>;
  graph: SerializedTaskGraph;
  createdAt: string;
  updatedAt: string;
  status: ExecutionStatus;
}

export interface SessionConfig {
  defaultAgent: AgentType;
  maxConcurrency: number;
  projectDir: string;
  chorusDir: string;
  claudePath: string;
  codexPath: string;
  anthropicApiKey?: string;
}

export interface AgentStreamEvent {
  type: 'stdout' | 'stderr' | 'exit';
  data: string;
  timestamp: number;
}

export interface AgentAdapter {
  readonly name: AgentType;
  execute(
    task: Task,
    config: SessionConfig,
    onEvent: (event: AgentStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<TaskResult>;
  checkAvailability(): Promise<boolean>;
}

export interface ClarificationResult {
  questions: string[];
  answers: string[];
}

export interface PlanResult {
  summary: string;
  tasks: Array<{
    id: string;
    title: string;
    description: string;
    dependsOn: string[];
    agent: AgentType;
  }>;
}
