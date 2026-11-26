import { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { REFACTORING_SUGGESTER_PROMPT } from '../prompts/refactoring-suggester.prompt.js';

export const refactoringSuggester: AgentDefinition = {
  description: 'Recommends architectural improvements and refactoring opportunities',
  prompt: REFACTORING_SUGGESTER_PROMPT,
  model: 'sonnet',
  tools: ['Read', 'Grep', 'Glob', 'Skill']
};
