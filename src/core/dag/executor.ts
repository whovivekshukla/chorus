import { EventEmitter } from 'node:events';
import type {
  TaskGraph,
  Task,
  TaskResult,
  SessionConfig,
  AgentAdapter,
  AgentStreamEvent,
} from '../types.js';
import { getReadyTasks, markTaskStatus, serializeGraph } from './graph.js';
import { JsonStateStore } from '../state/store.js';
import { WorkspaceManager } from '../workspace/workspace.js';

export interface DagExecutorEvents {
  'task:ready': (task: Task) => void;
  'task:running': (task: Task) => void;
  'task:completed': (task: Task, result: TaskResult) => void;
  'task:failed': (task: Task, error: Error) => void;
  'task:output': (task: Task, event: AgentStreamEvent) => void;
  'execution:complete': () => void;
  'execution:failed': (error: Error) => void;
}

export class DagExecutor extends EventEmitter {
  private graph: TaskGraph;
  private config: SessionConfig;
  private adapters: Map<string, AgentAdapter>;
  private stateStore: JsonStateStore;
  private workspace: WorkspaceManager;
  private runningTasks = new Set<string>();
  private abortControllers = new Map<string, AbortController>();

  constructor(
    graph: TaskGraph,
    config: SessionConfig,
    adapters: AgentAdapter[],
  ) {
    super();
    this.graph = graph;
    this.config = config;
    this.adapters = new Map(adapters.map((a) => [a.name, a]));
    this.stateStore = new JsonStateStore(config.chorusDir);
    this.workspace = new WorkspaceManager(config);
  }

  async execute(): Promise<void> {
    try {
      // Check which agents are needed and available
      const neededAgents = new Set<string>();
      for (const task of this.graph.tasks.values()) {
        neededAgents.add(task.agent);
      }

      const unavailable: string[] = [];
      for (const agentName of neededAgents) {
        const adapter = this.adapters.get(agentName);
        if (!adapter) {
          unavailable.push(agentName);
          continue;
        }
        const available = await adapter.checkAvailability();
        if (!available) {
          unavailable.push(agentName);
        }
      }

      if (unavailable.length > 0) {
        // Reassign unavailable agent tasks to an available agent
        const fallback = [...this.adapters.keys()].find(
          (name) => !unavailable.includes(name),
        );

        if (fallback) {
          for (const task of this.graph.tasks.values()) {
            if (unavailable.includes(task.agent)) {
              task.agent = fallback as any;
            }
          }
          this.emit('task:output', { id: 'system' } as Task, {
            type: 'stderr',
            data: `Agent(s) not available: ${unavailable.join(', ')}. Reassigned tasks to ${fallback}.`,
            timestamp: Date.now(),
          });
        } else {
          this.emit('execution:failed', new Error(
            `No agents available. Needed: ${[...neededAgents].join(', ')}. ` +
            `Make sure 'claude' and/or 'codex' CLI tools are installed and in your PATH.`
          ));
          return;
        }
      }

      await this.scheduleReadyTasks();
    } catch (error) {
      this.emit('execution:failed', error instanceof Error ? error : new Error(String(error)));
    }
  }

  async abort(): Promise<void> {
    for (const [, controller] of this.abortControllers) {
      controller.abort();
    }
  }

  private async scheduleReadyTasks(): Promise<void> {
    const ready = getReadyTasks(this.graph);

    if (ready.length === 0 && this.runningTasks.size === 0) {
      // Check if all tasks completed or some failed
      const allDone = Array.from(this.graph.tasks.values()).every(
        (t) => t.status === 'completed' || t.status === 'merged' || t.status === 'failed',
      );
      if (allDone) {
        this.emit('execution:complete');
        return;
      }
    }

    // Limit concurrency
    const slotsAvailable = this.config.maxConcurrency - this.runningTasks.size;
    const toRun = ready.slice(0, slotsAvailable);

    for (const task of toRun) {
      this.emit('task:ready', task);
      this.runTask(task);
    }
  }

  private async runTask(task: Task): Promise<void> {
    const adapter = this.adapters.get(task.agent);
    if (!adapter) {
      const err = new Error(`No adapter found for agent type: ${task.agent}`);
      markTaskStatus(this.graph, task.id, 'failed');
      this.emit('task:failed', task, err);
      await this.persistState();
      await this.scheduleReadyTasks();
      return;
    }

    markTaskStatus(this.graph, task.id, 'running');
    this.runningTasks.add(task.id);
    this.emit('task:running', task);

    // Set up workspace
    const workDir = await this.workspace.createTaskWorkspace(task.id);
    task.workDir = workDir;

    // Set up abort controller with 5 minute timeout
    const controller = new AbortController();
    this.abortControllers.set(task.id, controller);
    const timeout = setTimeout(() => controller.abort(), 5 * 60 * 1000);

    try {
      const result = await adapter.execute(
        task,
        this.config,
        (event) => this.emit('task:output', task, event),
        controller.signal,
      );

      task.result = result;

      if (result.exitCode === 0) {
        markTaskStatus(this.graph, task.id, 'completed');
        this.emit('task:completed', task, result);
      } else {
        // Retry logic
        if (task.retries < task.maxRetries) {
          task.retries++;
          markTaskStatus(this.graph, task.id, 'pending');
        } else {
          markTaskStatus(this.graph, task.id, 'failed');
          this.emit('task:failed', task, new Error(`Agent exited with code ${result.exitCode}`));
        }
      }
    } catch (error) {
      if (task.retries < task.maxRetries) {
        task.retries++;
        markTaskStatus(this.graph, task.id, 'pending');
      } else {
        markTaskStatus(this.graph, task.id, 'failed');
        this.emit('task:failed', task, error instanceof Error ? error : new Error(String(error)));
      }
    } finally {
      clearTimeout(timeout);
      this.runningTasks.delete(task.id);
      this.abortControllers.delete(task.id);
      await this.persistState();
      await this.scheduleReadyTasks();
    }
  }

  private async persistState(): Promise<void> {
    try {
      const state = await this.stateStore.load();
      state.graph = serializeGraph(this.graph);
      state.status = 'executing';
      await this.stateStore.save(state);
    } catch {
      // State persistence failure is non-fatal during execution
    }
  }
}
