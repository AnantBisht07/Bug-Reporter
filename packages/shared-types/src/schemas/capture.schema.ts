// TypeScript types are only checked at development time.

// They do not protect you at runtime.

//Example:
// the frontend may send bad JSON to the backend.
// TypeScript will not save you there.

// So you need runtime validation.
// That is why zod schema exists.

import { z } from 'zod';

export const BugCapturePayloadSchema = z.object({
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
            type: z.enum(['log', 'warn', 'error', 'runtime']),
            message: z.string(),
            timestamp: z.number()
        })
    ),
    networkFailures: z.array( // the schema pass into array of objects here.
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