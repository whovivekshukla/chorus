import React from 'react';
import { Box, Text } from 'ink';
import type { AgentType } from './core/index.js';
import { Create } from './commands/create.js';
import { Resume } from './commands/resume.js';
import { Status } from './commands/status.js';

interface AppProps {
  command: string;
  agent: AgentType;
  concurrency: number;
}

export function App({ command, agent, concurrency }: AppProps) {
  switch (command) {
    case 'create':
      return <Create agent={agent} concurrency={concurrency} />;
    case 'resume':
      return <Resume agent={agent} concurrency={concurrency} />;
    case 'status':
      return <Status />;
    default:
      return (
        <Box flexDirection="column">
          <Text color="red">Unknown command: {command}</Text>
          <Text>Available commands: create, resume, status</Text>
        </Box>
      );
  }
}
