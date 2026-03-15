import React, { useState } from 'react';
import { Box, Text, useInput } from 'ink';
import Spinner from 'ink-spinner';
import type { Task } from '../core/index.js';

interface TaskListProps {
  tasks: Task[];
  taskLogs?: Map<string, string[]>;
  interactive?: boolean;
}

function statusIcon(status: string): React.ReactNode {
  switch (status) {
    case 'completed':
    case 'merged':
      return <Text color="green">[done]</Text>;
    case 'running':
      return <Text color="blue"><Spinner type="dots" /></Text>;
    case 'failed':
      return <Text color="red">[fail]</Text>;
    case 'ready':
      return <Text color="yellow">[next]</Text>;
    case 'pending':
    default:
      return <Text dimColor>[wait]</Text>;
  }
}

function durationStr(task: Task): string {
  if (!task.result?.durationMs) return '';
  const secs = Math.round(task.result.durationMs / 1000);
  return secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

export function TaskList({ tasks, taskLogs, interactive = true }: TaskListProps) {
  const [expandedTasks, setExpandedTasks] = useState<Set<string>>(new Set());
  const [selectedIndex, setSelectedIndex] = useState(0);

  useInput((input, key) => {
    if (!interactive) return;

    if (key.upArrow) {
      setSelectedIndex((i) => Math.max(0, i - 1));
    } else if (key.downArrow) {
      setSelectedIndex((i) => Math.min(tasks.length - 1, i + 1));
    } else if (input === ' ' || key.return) {
      const task = tasks[selectedIndex];
      if (task) {
        setExpandedTasks((prev) => {
          const next = new Set(prev);
          if (next.has(task.id)) {
            next.delete(task.id);
          } else {
            next.add(task.id);
          }
          return next;
        });
      }
    }
  }, { isActive: interactive });

  return (
    <Box flexDirection="column">
      {tasks.map((task, index) => {
        const isSelected = interactive && index === selectedIndex;
        const isExpanded = expandedTasks.has(task.id);
        const logs = taskLogs?.get(task.id) ?? [];
        const hasLogs = logs.length > 0;
        const expandHint = hasLogs ? (isExpanded ? ' [-]' : ' [+]') : '';

        return (
          <Box key={task.id} flexDirection="column">
            <Box gap={1}>
              {interactive && (
                <Text color={isSelected ? 'cyan' : undefined}>
                  {isSelected ? '>' : ' '}
                </Text>
              )}
              {statusIcon(task.status)}
              <Text bold>{task.title}</Text>
              <Text dimColor>({task.agent})</Text>
              {task.result && <Text dimColor>{durationStr(task)}</Text>}
              {hasLogs && <Text dimColor>{expandHint}</Text>}
            </Box>

            {isExpanded && hasLogs && (
              <Box
                flexDirection="column"
                marginLeft={interactive ? 4 : 2}
                borderStyle="single"
                borderColor={task.status === 'failed' ? 'red' : 'gray'}
                paddingX={1}
              >
                {task.status === 'failed' && task.result?.stderr && (
                  <Box flexDirection="column" marginBottom={1}>
                    <Text color="red" bold>stderr:</Text>
                    {task.result.stderr.split('\n').slice(-10).map((line, i) => (
                      <Text key={`err-${i}`} color="red" wrap="truncate">{line}</Text>
                    ))}
                  </Box>
                )}
                <Text dimColor bold>logs ({logs.length} lines):</Text>
                {logs.slice(-15).map((line, i) => (
                  <Text key={i} dimColor wrap="truncate">{line}</Text>
                ))}
              </Box>
            )}
          </Box>
        );
      })}
      {interactive && tasks.length > 0 && (
        <Box marginTop={1}>
          <Text dimColor>Use arrow keys to navigate, space/enter to expand logs</Text>
        </Box>
      )}
    </Box>
  );
}
