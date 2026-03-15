import type { TaskGraph, SerializedTaskGraph, Task } from '../types.js';

export function serializeGraph(graph: TaskGraph): SerializedTaskGraph {
  return {
    tasks: Array.from(graph.tasks.values()),
  };
}

export function deserializeGraph(serialized: SerializedTaskGraph): TaskGraph {
  const tasks = new Map<string, Task>();
  const adjacency = new Map<string, string[]>();

  for (const task of serialized.tasks) {
    tasks.set(task.id, task);
    adjacency.set(task.id, []);
  }

  // Build adjacency from dependsOn (reverse edges: parent → children)
  for (const task of serialized.tasks) {
    for (const depId of task.dependsOn) {
      const children = adjacency.get(depId);
      if (children && !children.includes(task.id)) {
        children.push(task.id);
      }
    }
  }

  return { tasks, adjacency };
}
