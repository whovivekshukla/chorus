import type { Task, TaskGraph, TaskStatus, SerializedTaskGraph } from '../types.js';

export function buildGraph(tasks: Task[]): TaskGraph {
  const taskMap = new Map<string, Task>();
  const adjacency = new Map<string, string[]>();

  for (const task of tasks) {
    taskMap.set(task.id, task);
    adjacency.set(task.id, []);
  }

  // Build forward edges (parent → children who depend on parent)
  for (const task of tasks) {
    for (const depId of task.dependsOn) {
      const children = adjacency.get(depId);
      if (children) {
        children.push(task.id);
      }
    }
  }

  return { tasks: taskMap, adjacency };
}

export function validateGraph(graph: TaskGraph): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Check all dependsOn references exist
  for (const [id, task] of graph.tasks) {
    for (const depId of task.dependsOn) {
      if (!graph.tasks.has(depId)) {
        errors.push(`Task "${id}" depends on unknown task "${depId}"`);
      }
    }
  }

  // Cycle detection via DFS
  const visited = new Set<string>();
  const inStack = new Set<string>();

  function dfs(nodeId: string): boolean {
    if (inStack.has(nodeId)) return true; // cycle
    if (visited.has(nodeId)) return false;

    visited.add(nodeId);
    inStack.add(nodeId);

    const children = graph.adjacency.get(nodeId) ?? [];
    for (const child of children) {
      if (dfs(child)) {
        errors.push(`Cycle detected involving task "${nodeId}" → "${child}"`);
        return true;
      }
    }

    inStack.delete(nodeId);
    return false;
  }

  for (const id of graph.tasks.keys()) {
    if (!visited.has(id)) {
      dfs(id);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function getReadyTasks(graph: TaskGraph): Task[] {
  const ready: Task[] = [];

  for (const task of graph.tasks.values()) {
    if (task.status !== 'pending') continue;

    const allDepsMet = task.dependsOn.every((depId) => {
      const dep = graph.tasks.get(depId);
      return dep && (dep.status === 'completed' || dep.status === 'merged');
    });

    if (allDepsMet) {
      ready.push(task);
    }
  }

  return ready;
}

export function markTaskStatus(graph: TaskGraph, taskId: string, status: TaskStatus): void {
  const task = graph.tasks.get(taskId);
  if (task) {
    task.status = status;
  }
}

export function serializeGraph(graph: TaskGraph): SerializedTaskGraph {
  return {
    tasks: Array.from(graph.tasks.values()),
  };
}

export function deserializeGraph(serialized: SerializedTaskGraph): TaskGraph {
  return buildGraph(serialized.tasks);
}

export function topologicalSort(graph: TaskGraph): string[] {
  const sorted: string[] = [];
  const visited = new Set<string>();

  function visit(id: string): void {
    if (visited.has(id)) return;
    visited.add(id);

    const task = graph.tasks.get(id);
    if (task) {
      for (const depId of task.dependsOn) {
        visit(depId);
      }
    }

    sorted.push(id);
  }

  for (const id of graph.tasks.keys()) {
    visit(id);
  }

  return sorted;
}
