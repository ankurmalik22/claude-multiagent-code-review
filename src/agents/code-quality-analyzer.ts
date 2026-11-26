import { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { CODE_QUALITY_ANALYZER_PROMPT } from '../prompts/code-quality-analyzer.prompt.js';

export const codeQualityAnalyzer: AgentDefinition = {
  description: 'Analyzes code for quality issues including smells, anti-patterns, and best practice violations',
  prompt: CODE_QUALITY_ANALYZER_PROMPT,
  model: 'sonnet',
  tools: ['Read', 'Grep', 'Glob', 'Skill']
};
