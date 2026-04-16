import { z } from "zod"

export const bugCapturePayloadSchema = z.object({
  page: z.object({
    url: z.string().url(),
    title: z.string(),
    viewport: z.string(),
    userAgent: z.string()
  }),
  dom: z.object({
    selectedText: z.string().optional(),
    selectorHint: z.string().optional()
  }),
  consoleEvents: z.array(
    z.object({
      type: z.enum(["log", "warn", "error", "runtime"]),
      message: z.string(),
      timestamp: z.number(),
      stack: z.string().optional()
    })
  ),
  networkFailures: z.array(
    z.object({
      method: z.string(),
      url: z.string(),
      status: z.number(),
      timestamp: z.number()
    })
  ),
  userNote: z.string(),
  screenshotDataUrl: z.string().optional()
})

export const BugCapturePayloadSchema = bugCapturePayloadSchema
