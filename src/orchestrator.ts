import { query, AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { ReviewReport, ReviewReportSchema, ReviewReportJSONSchema } from './types/report-types.js';
import { codeQualityAnalyzer, testCoverageAnalyzer, refactoringSuggester } from './agents/index.js';
import { buildOrchestratorPrompt } from './prompts/index.js';
import { mcpServersConfig } from './config/mcp.config.js';
import { logReviewStart, logReviewComplete, logReviewError } from './utils/logger.js';

/**
 * Orchestrator configuration options
 */
export interface OrchestratorOptions {
  model?: string;
}

/**
 * Main Code Review Orchestrator
 * Coordinates subagents to analyze pull requests and generate comprehensive reports
 */
export class CodeReviewOrchestrator {
  private model: string;

  constructor(options: OrchestratorOptions = {}) {
    this.model = options.model || process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5-20250929';
  }

  /**
   * Review a pull request using parallel subagent analysis
   * @param owner - Repository owner
   * @param repo - Repository name
   * @param prNumber - Pull request number
   * @returns Complete review report
   */
  async reviewPullRequest(
    owner: string,
    repo: string,
    prNumber: number
  ): Promise<ReviewReport> {
    const startTime = Date.now();

    try {
      logReviewStart(owner, repo, prNumber);

      // Build the orchestrator prompt
      const orchestratorPrompt = buildOrchestratorPrompt(owner, repo, prNumber);

      // Run the orchestrator with subagents
      const report = await this.runOrchestratorQuery(
        owner,
        repo,
        prNumber,
        orchestratorPrompt
      );

      const duration = Date.now() - startTime;
      logReviewComplete(owner, repo, prNumber, report.summary.overallScore, duration);

      return report;
    } catch (error) {
      logReviewError(owner, repo, prNumber, error as Error);
      throw error;
    }
  }

  /**
   * Run the orchestrator query with subagents
   */
  private async runOrchestratorQuery(
    owner: string,
    repo: string,
    prNumber: number,
    orchestratorPrompt: string
  ): Promise<ReviewReport> {
    const subagents: Record<string, AgentDefinition> = {
      codeQualityAnalyzer,
      testCoverageAnalyzer,
      refactoringSuggester
    };

    let finalReport: ReviewReport | null = null;
    let failure: string | null = null;
    const startTime = Date.now();

    for await (const message of query({
      prompt: orchestratorPrompt,
      options: {
        model: this.model,
        agents: subagents,
        allowedTools: ['Task', 'mcp__github', 'mcp__eslint'],
        mcpServers: mcpServersConfig as any,
        maxTurns: 20,
        outputFormat: {
          type: 'json_schema',
          schema: ReviewReportJSONSchema
        }
      }
    })) {
      if (message.type !== 'result') continue;

      if (message.subtype === 'success') {
        const parsed = ReviewReportSchema.safeParse(message.structured_output);
        if (parsed.success) {
          finalReport = parsed.data;
        } else {
          failure = `structured_output failed validation: ${parsed.error.message}`;
        }
      } else {
        failure = `query ended with ${message.subtype}`;
      }
    }

    if (!finalReport) {
      throw new Error(`Code review produced no valid report: ${failure ?? 'no structured_output returned'}`);
    }

    finalReport.pullRequest = { owner, repo, number: prNumber };
    finalReport.metadata.analyzedAt = new Date().toISOString();
    finalReport.metadata.duration = Date.now() - startTime;
    return finalReport;
  }
}
