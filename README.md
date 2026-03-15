# Chorus

CLI-first AI agent orchestrator for non-coders. Describe what you want built in plain English — Chorus decomposes it into tasks, runs AI agents in parallel, and delivers a working project.

## Setup

```bash
pnpm install
pnpm build
```

Link the CLI globally so you can use `chorus` from anywhere:

```bash
cd packages/cli
pnpm link --global
```

Make sure you have at least one of these CLI agents installed:

- [Claude Code](https://docs.anthropic.com/en/docs/claude-code) — `claude` CLI
- [OpenAI Codex](https://github.com/openai/codex) — `codex` CLI

## Usage

### Create a project

```bash
chorus create
```

This walks you through:

1. Describe what you want to build
2. Answer a few clarifying questions (tech stack, scale, etc.)
3. Review and approve the task plan
4. Agents build your project in parallel
5. Outputs are merged into your current directory

### Resume an interrupted build

```bash
chorus resume
```

Picks up where a failed or interrupted `chorus create` left off. Completed tasks are not re-run.

### Check build status

```bash
chorus status
```

Shows task progress, completion percentage, and any failures.

## Options

```
--agent, -a     Default agent: "claude-code" or "codex" (default: claude-code)
--concurrency, -c   Max parallel agents (default: 3)
```

Example:

```bash
chorus create --agent codex --concurrency 2
```

## Project structure

```
.chorus/              # Created in your project directory
├── state.json        # Session state (enables resume)
├── plan.md           # Build summary
├── workspaces/       # Isolated workspace per task
└── logs/             # Full agent output logs
```

## Development

```bash
pnpm dev          # Watch mode for both packages
pnpm build        # Build both packages
pnpm test         # Run tests
```

Monorepo layout:

- `packages/core` — orchestration engine (DAG executor, agents, planner, supervisor)
- `packages/cli` — terminal UI (ink components, commands)
# chorus
