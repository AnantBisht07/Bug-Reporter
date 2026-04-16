import type { GeneratedIssue } from "../types/issue.js"

export function generatedIssueToMarkdown(issue: GeneratedIssue): string {
  const lines = [
    `# ${issue.title}`,
    "",
    "## Summary",
    issue.summary,
    "",
    "## Steps to Reproduce",
    ...issue.stepsToReproduce.map((step, index) => `${index + 1}. ${step}`),
    "",
    "## Expected Behavior",
    issue.expectedBehavior,
    "",
    "## Actual Behavior",
    issue.actualBehavior
  ]

  if (issue.severity) {
    lines.push("", "## Severity", issue.severity)
  }

  return lines.join("\n").trim()
}
