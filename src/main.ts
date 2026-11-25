import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { CodeReviewOrchestrator } from './orchestrator.js';
import { ReportGenerator } from './utils/report-generator.js';
import { logger, logReviewError } from './utils/logger.js';

// Load environment variables
dotenv.config();

/**
 * Main entry point for the Claude Multi-Agent Code Review System
 * Usage: npm run dev <owner> <repo> <pr-number>
 */
async function main() {
  const [owner, repo, prStr] = process.argv.slice(2);

  try {
    // Validate command line arguments
    if (!owner || !repo || !prStr) {
      console.error('❌ Missing required arguments');
      console.error('Usage: npm run dev <owner> <repo> <pr-number>');
      console.error('Example: npm run dev facebook react 12345');
      process.exit(1);
    }

    // Validate PR number is an integer
    const prNumber = parseInt(prStr, 10);
    if (isNaN(prNumber) || prNumber <= 0) {
      console.error(`❌ Invalid PR number: "${prStr}". Must be a positive integer.`);
      process.exit(1);
    }

    // Validate authentication method
    const hasAnthropicApiKey = process.env.ANTHROPIC_API_KEY;
    const hasAwsAuth = process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY;

    if (!hasAnthropicApiKey && !hasAwsAuth) {
      console.error('❌ No authentication method configured');
      console.error('Please set one of:');
      console.error('  Option 1 - Anthropic API: ANTHROPIC_API_KEY=sk-ant-...');
      console.error('  Option 2 - AWS Bedrock: AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY');
      process.exit(1);
    }

    // Log authentication method being used
    if (hasAwsAuth) {
      if (!process.env.AWS_REGION) {
        console.error('❌ AWS_REGION is required when using AWS Bedrock');
        process.exit(1);
      }
      logger.info('🔐 Using AWS Bedrock authentication');
    } else {
      logger.info('🔐 Using Anthropic API authentication');
    }

    // Validate ANTHROPIC_MODEL environment variable
    const model = process.env.ANTHROPIC_MODEL;
    if (!model) {
      console.error('❌ ANTHROPIC_MODEL environment variable is required');
      console.error('Set it in your .env file:');
      console.error('  ANTHROPIC_MODEL=claude-sonnet-4-5-20250929');
      process.exit(1);
    }

    logger.info(`📊 Starting code review for ${owner}/${repo}#${prNumber}`);
    logger.info(`🤖 Using model: ${model}`);

    // Create orchestrator instance
    const orchestrator = new CodeReviewOrchestrator({ model });

    // Run the code review
    const report = await orchestrator.reviewPullRequest(owner, repo, prNumber);

    logger.info('✅ Code review completed successfully');

    // Generate formatted reports
    const reportGenerator = new ReportGenerator();

    // Create reports directory if it doesn't exist
    const reportsDir = path.join(process.cwd(), 'reports');
    if (!fs.existsSync(reportsDir)) {
      fs.mkdirSync(reportsDir, { recursive: true });
      logger.info(`📁 Created reports directory: ${reportsDir}`);
    }

    // Generate and save Markdown report
    const markdownReport = reportGenerator.generateMarkdownReport(report);
    const markdownPath = path.join(reportsDir, `${owner}_${repo}_${prNumber}.md`);
    fs.writeFileSync(markdownPath, markdownReport);
    logger.info(`💾 Markdown report saved: ${markdownPath}`);

    // Generate and save HTML report
    const htmlReport = reportGenerator.generateHTMLReport(report);
    const htmlPath = path.join(reportsDir, `${owner}_${repo}_${prNumber}.html`);
    fs.writeFileSync(htmlPath, htmlReport);
    logger.info(`💾 HTML report saved: ${htmlPath}`);

    // Generate and save JSON report
    const jsonReport = reportGenerator.generateJSONReport(report);
    const jsonPath = path.join(reportsDir, `${owner}_${repo}_${prNumber}.json`);
    fs.writeFileSync(jsonPath, jsonReport);
    logger.info(`💾 JSON report saved: ${jsonPath}`);

    // Print summary
    console.log('\n📋 Review Summary:');
    console.log(`   Overall Score: ${report.summary.overallScore}/100`);
    console.log(`   Total Files Reviewed: ${report.summary.totalFiles}`);
    console.log(`   Critical Issues: ${report.summary.criticalIssues}`);
    console.log(`   High Priority Tests: ${report.summary.highPriorityTests}`);
    console.log(`   Refactoring Opportunities: ${report.summary.refactoringOpportunities}`);
    console.log(`   Duration: ${report.metadata.duration}ms`);
    console.log('\n✨ Reports generated successfully!');
  } catch (error) {
    logReviewError('', '', 0, error as Error);
    console.error('❌ Error during code review:', error);
    process.exit(1);
  }
}

main();
