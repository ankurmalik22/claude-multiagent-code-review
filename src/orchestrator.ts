import { query, AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { ReviewReport } from './types/report-types.js';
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

    // Execute the orchestrator query
    for await (const message of query({
      prompt: orchestratorPrompt,
      options: {
        model: this.model,
        agents: subagents,
        allowedTools: ['Task', 'mcp__github', 'mcp__eslint'],
        mcpServers: mcpServersConfig as any,
        maxTurns: 20
      }
    })) {
      // Check for successful result
      if (message.type === 'result' && message.subtype === 'success') {
        finalReport = this.buildReportFromResult(message.result, owner, repo, prNumber);
      }
    }

    // If no report was generated, create a default one
    if (!finalReport) {
      finalReport = this.createDefaultReport(owner, repo, prNumber);
    }

    return finalReport;
  }

  /**
   * Build report from orchestrator result
   */
  private buildReportFromResult(
    result: any,
    owner: string,
    repo: string,
    prNumber: number
  ): ReviewReport {
    // Parse the result if it's a string
    let parsed = result;
    if (typeof result === 'string') {
      try {
        parsed = JSON.parse(result);
      } catch {
        // Keep as string
      }
    }

    // Create a well-structured report from the analysis
    return {
      pullRequest: {
        owner,
        repo,
        number: prNumber
      },
      fileReviews: this.extractFileReviews(parsed),
      summary: this.extractSummary(parsed),
      recommendations: this.extractRecommendations(parsed),
      metadata: {
        analyzedAt: new Date().toISOString(),
        duration: Date.now(),
        agentVersions: {
          codeQuality: '1.0.0',
          testCoverage: '1.0.0',
          refactoring: '1.0.0',
          orchestrator: '1.0.0'
        }
      }
    };
  }

  /**
   * Create a default report when analysis fails
   */
  private createDefaultReport(owner: string, repo: string, prNumber: number): ReviewReport {
    return {
      pullRequest: {
        owner,
        repo,
        number: prNumber
      },
      fileReviews: [
        {
          file: 'unknown.ts',
          codeQuality: {
            file: 'unknown.ts',
            issues: [],
            overallScore: 0,
            summary: 'Could not analyze file'
          },
          testCoverage: {
            file: 'unknown.ts',
            hasTests: false,
            testFiles: [],
            untestedPaths: [],
            coverageEstimate: 0,
            summary: 'No test coverage data available'
          },
          refactorings: {
            file: 'unknown.ts',
            suggestions: [],
            summary: 'No refactoring suggestions'
          }
        }
      ],
      summary: {
        totalFiles: 1,
        overallScore: 0,
        criticalIssues: 0,
        highPriorityTests: 0,
        refactoringOpportunities: 0
      },
      recommendations: [],
      metadata: {
        analyzedAt: new Date().toISOString(),
        duration: 0,
        agentVersions: {
          codeQuality: '1.0.0',
          testCoverage: '1.0.0',
          refactoring: '1.0.0',
          orchestrator: '1.0.0'
        }
      }
    };
  }

  /**
   * Extract file reviews from parsed result
   */
  private extractFileReviews(parsed: any): ReviewReport['fileReviews'] {
    if (!parsed || !Array.isArray(parsed.fileReviews)) {
      return [];
    }
    return parsed.fileReviews;
  }

  /**
   * Extract summary from parsed result
   */
  private extractSummary(parsed: any): ReviewReport['summary'] {
    // Calculate summary from file reviews if not provided
    if (!parsed || !parsed.summary) {
      let totalFiles = 0;
      let overallScore = 0;
      let criticalIssues = 0;
      let highPriorityTests = 0;
      let refactoringOpportunities = 0;

      if (parsed && Array.isArray(parsed.fileReviews)) {
        totalFiles = parsed.fileReviews.length;
        for (const review of parsed.fileReviews) {
          if (review.codeQuality?.issues) {
            criticalIssues += review.codeQuality.issues.filter(
              (i: any) => i.severity === 'critical'
            ).length;
            overallScore += review.codeQuality.overallScore || 0;
          }
          if (review.testCoverage?.untestedPaths) {
            highPriorityTests += review.testCoverage.untestedPaths.filter(
              (p: any) => p.priority === 'high'
            ).length;
          }
          if (review.refactorings?.suggestions) {
            refactoringOpportunities += review.refactorings.suggestions.length;
          }
        }
        if (totalFiles > 0) {
          overallScore = Math.round(overallScore / totalFiles);
        }
      }

      return {
        totalFiles,
        overallScore,
        criticalIssues,
        highPriorityTests,
        refactoringOpportunities
      };
    }
    return parsed.summary;
  }

  /**
   * Extract recommendations from parsed result
   */
  private extractRecommendations(parsed: any): ReviewReport['recommendations'] {
    if (!parsed || !Array.isArray(parsed.recommendations)) {
      return [];
    }
    return parsed.recommendations;
  }
}
