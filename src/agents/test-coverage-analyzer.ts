import { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { TEST_COVERAGE_ANALYZER_PROMPT } from '../prompts/test-coverage-analyzer.prompt.js';

export const testCoverageAnalyzer: AgentDefinition = {
  description: 'Evaluates test completeness and suggests missing test cases',
  prompt: TEST_COVERAGE_ANALYZER_PROMPT,
  model: 'sonnet',
  tools: ['Read', 'Grep', 'Glob', 'Skill']
};
