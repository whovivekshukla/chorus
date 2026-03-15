import type { PlanResult, ClarificationResult, SessionConfig, AgentType } from '../types.js';
import { queryAgent } from '../agents/query.js';

const CLARIFICATION_PROMPT = `You are Chorus, an AI project planner. The user wants to build something and has described it in plain English. Your job is to ask 3-6 clarifying questions that will help you create a precise task breakdown.

Focus your questions on:
- Target users and use case
- Technology preferences (frameworks, languages)
- Scale expectations (is this a prototype or production?)
- Key features that are must-have vs nice-to-have
- Any integrations or external services needed

IMPORTANT: If the user's input is vague, unclear, or not a software project description (e.g. just a greeting like "hey" or "hello"), you should still respond with questions that help them articulate what they want to build.

You MUST respond with ONLY a valid JSON object. No other text, no markdown fences, no explanation before or after the JSON:
{
  "questions": ["question 1", "question 2", ...]
}

Keep questions short and jargon-free — the user may not be technical.

User's idea: `;

const PLANNING_PROMPT = `You are Chorus, an AI project planner that decomposes software projects into parallelizable tasks.

Given the user's project description and their answers to clarifying questions, create a detailed task breakdown as a directed acyclic graph (DAG).

Rules:
1. Each task should be a self-contained unit of work that one AI coding agent can complete in isolation.
2. Tasks that don't depend on each other should have NO dependency edges — they will run in parallel.
3. Minimize dependencies. Only add a dependsOn edge when a task truly cannot start without another task's output.
4. The first task(s) should be foundational (project setup, core config, shared types).
5. Keep tasks granular — a task should take an AI agent 2-5 minutes, not 30 minutes.
6. Each task description must be detailed enough for an AI agent to complete without additional context.
7. Include file paths the agent should create/modify.
8. For the "agent" field, use "claude-code" for complex logic and architecture, "codex" for boilerplate and repetitive code.

You MUST respond with ONLY a valid JSON object. No other text, no markdown fences, no explanation before or after the JSON:
{
  "summary": "One-paragraph project summary",
  "tasks": [
    {
      "id": "task-001",
      "title": "Short human-readable title",
      "description": "Detailed instructions for the AI agent including file paths, expected behavior, and any relevant context",
      "dependsOn": [],
      "agent": "claude-code"
    }
  ]
}

`;

function extractJson(raw: string): string {
  // Try to find a JSON object in the response
  // Strip markdown fences
  let cleaned = raw.replace(/^```json?\s*\n?/gm, '').replace(/\n?```\s*$/gm, '').trim();

  // Try to find the first { and last } to extract JSON
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  return cleaned;
}

export class Planner {
  private config: SessionConfig;

  constructor(config: SessionConfig) {
    this.config = config;
  }

  async generateClarifications(userPrompt: string): Promise<ClarificationResult> {
    const raw = await queryAgent(
      CLARIFICATION_PROMPT + userPrompt,
      this.config,
      this.config.defaultAgent,
    );

    try {
      const cleaned = extractJson(raw);
      const parsed = JSON.parse(cleaned) as { questions: string[] };

      if (!parsed.questions || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        throw new Error('No questions returned');
      }

      return {
        questions: parsed.questions,
        answers: [],
      };
    } catch {
      // Agent returned conversational text instead of JSON.
      // This happens when the user's input is too vague.
      // Fall back to generic clarification questions.
      return {
        questions: [
          "What kind of software do you want to build? (e.g., website, mobile app, API, CLI tool)",
          "Who will use it? (e.g., yourself, your team, customers)",
          "What's the most important feature it should have?",
          "Do you have a preference for technology? (e.g., React, Python, Node.js — or no preference)",
          "Is this a quick prototype or something you want to grow over time?",
        ],
        answers: [],
      };
    }
  }

  async generatePlan(
    userPrompt: string,
    clarification: ClarificationResult,
  ): Promise<PlanResult> {
    const qaContext = clarification.questions
      .map((q, i) => `Q: ${q}\nA: ${clarification.answers[i] ?? 'No answer'}`)
      .join('\n\n');

    const prompt = `${PLANNING_PROMPT}Project idea: ${userPrompt}\n\nClarifications:\n${qaContext}`;

    const raw = await queryAgent(prompt, this.config, this.config.defaultAgent);

    try {
      const cleaned = extractJson(raw);
      const parsed = JSON.parse(cleaned) as PlanResult;

      if (!parsed.tasks || !Array.isArray(parsed.tasks) || parsed.tasks.length === 0) {
        throw new Error('No tasks in plan');
      }

      // Validate and normalize
      for (const task of parsed.tasks) {
        if (!task.agent || !['claude-code', 'codex'].includes(task.agent)) {
          task.agent = 'claude-code' as AgentType;
        }
        if (!task.dependsOn) {
          task.dependsOn = [];
        }
      }

      return parsed;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Failed to generate a project plan. The AI agent returned an unexpected response. ` +
        `Try being more specific about what you want to build.\n\nDetails: ${message}`
      );
    }
  }
}
