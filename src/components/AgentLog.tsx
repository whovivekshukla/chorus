import React from 'react';
import { Box, Text } from 'ink';

interface AgentLogProps {
  lines: string[];
  maxLines?: number;
}

export function AgentLog({ lines, maxLines = 10 }: AgentLogProps) {
  const visible = lines.slice(-maxLines);

  return (
    <Box flexDirection="column" borderStyle="single" borderColor="gray" paddingX={1}>
      {visible.length === 0 ? (
        <Text dimColor>Waiting for agent output...</Text>
      ) : (
        visible.map((line, i) => (
          <Text key={i} dimColor wrap="truncate">
            {line}
          </Text>
        ))
      )}
    </Box>
  );
}
