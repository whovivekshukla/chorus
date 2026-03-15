import React from 'react';
import { Box, Text } from 'ink';
import InkSpinner from 'ink-spinner';

interface SpinnerProps {
  label: string;
}

export function Spinner({ label }: SpinnerProps) {
  return (
    <Box gap={1}>
      <Text color="blue">
        <InkSpinner type="dots" />
      </Text>
      <Text>{label}</Text>
    </Box>
  );
}
