//runtime guard for the API response contract.

import { z } from "zod"

export const generatedIssueSchema = z.object({
  title: z.string(),
  summary: z.string(),
  stepsToReproduce: z.array(z.string()),
  expectedBehavior: z.string(),
  actualBehavior: z.string(),
  severity: z.enum(["low", "medium", "high"]).optional()
})

export type GeneratedIssueInput = z.infer<typeof generatedIssueSchema>