#!/usr/bin/env node
import { render } from 'ink';
import meow from 'meow';
import React from 'react';
import { App } from './app.js';

const cli = meow(
  `
  Usage
    $ chorus <command>

  Commands
    create    Describe what you want to build, and Chorus builds it
    resume    Resume a previously interrupted build
    status    Show the current build status

  Examples
    $ chorus create
    $ chorus resume
    $ chorus status
`,
  {
    importMeta: import.meta,
    flags: {
      agent: {
        type: 'string',
        default: 'claude-code',
        shortFlag: 'a',
      },
      concurrency: {
        type: 'number',
        default: 3,
        shortFlag: 'c',
      },
    },
  },
);

const command = cli.input[0] ?? 'create';
const flags = cli.flags as { agent: string; concurrency: number };

render(
  <App
    command={command}
    agent={flags.agent as 'claude-code' | 'codex'}
    concurrency={flags.concurrency}
  />,
);
