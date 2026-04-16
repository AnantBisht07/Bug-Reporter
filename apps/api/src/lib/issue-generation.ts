import "../env.js"
import {
  generatedIssueSchema,
  redactBugCapturePayload,
  type BugCapturePayload,
  type ConsoleEvent,
  type GeneratedIssue,
  type NetworkFailure
} from "@repo/shared-types"

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
const DEFAULT_GROQ_MODEL = process.env.GROQ_MODEL ?? "llama-3.1-8b-instant"

function trimText(value: string, maxLength: number) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value
}

function trimStack(stack?: string) {
  if (!stack) {
    return undefined
  }

  return stack
    .split("\n")
    .slice(0, 6)
    .join("\n")
}

function dedupeConsoleEvents(events: ConsoleEvent[]) {
  const seen = new Set<string>()
  const deduped: ConsoleEvent[] = []

  for (const event of events) {
    const key = `${event.type}:${event.message}:${event.stack ?? ""}`

    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    deduped.push({
      ...event,
      message: trimText(event.message, 280),
      stack: trimStack(event.stack)
    })
  }

  return deduped
    .sort((left, right) => right.timestamp - left.timestamp)
    .slice(0, 5)
}

function pickRelevantNetworkFailures(failures: NetworkFailure[]) {
  const deduped = new Map<string, NetworkFailure>()

  for (const failure of failures) {
    const key = `${failure.method}:${failure.url}:${failure.status}`
    const existing = deduped.get(key)

    if (!existing || existing.timestamp < failure.timestamp) {
      deduped.set(key, failure)
    }
  }

  return [...deduped.values()]
    .sort((left, right) => {
      const leftScore = left.status === 0 ? 3 : left.status >= 500 ? 2 : 1
      const rightScore = right.status === 0 ? 3 : right.status >= 500 ? 2 : 1

      if (leftScore !== rightScore) {
        return rightScore - leftScore
      }

      return right.timestamp - left.timestamp
    })
    .slice(0, 5)
    .map((failure) => ({
      ...failure,
      url: trimText(failure.url, 220)
    }))
}

function buildEvidenceSummary(payload: BugCapturePayload) {
  const consoleEvents = dedupeConsoleEvents(payload.consoleEvents)
  const networkFailures = pickRelevantNetworkFailures(payload.networkFailures)

  return {
    note: trimText(payload.userNote || "No user note provided.", 500),
    page: payload.page,
    dom: {
      selectedText: trimText(payload.dom.selectedText || "", 200),
      selectorHint: trimText(payload.dom.selectorHint || "", 120)
    },
    consoleEvents,
    networkFailures,
    hasScreenshot: Boolean(payload.screenshotDataUrl)
  }
}

function estimateSeverity(payload: BugCapturePayload): GeneratedIssue["severity"] {
  if (
    payload.consoleEvents.some((event) => event.type === "runtime") ||
    payload.networkFailures.some((failure) => failure.status >= 500 || failure.status === 0)
  ) {
    return "high"
  }

  if (
    payload.consoleEvents.some((event) => event.type === "error") ||
    payload.networkFailures.some((failure) => failure.status >= 400)
  ) {
    return "medium"
  }

  return "low"
}

function buildFallbackIssue(payload: BugCapturePayload): GeneratedIssue {
  const topConsoleEvent = dedupeConsoleEvents(payload.consoleEvents)[0]
  const topNetworkFailure = pickRelevantNetworkFailures(payload.networkFailures)[0]
  const severity = estimateSeverity(payload)

  const actualBehavior = topConsoleEvent
    ? topConsoleEvent.message
    : topNetworkFailure
    ? `${topNetworkFailure.method} ${topNetworkFailure.url} returned ${
        topNetworkFailure.status === 0 ? "a network error" : `HTTP ${topNetworkFailure.status}`
      }.`
    : payload.userNote || "A bug was observed on the page."

  return generatedIssueSchema.parse({
    title:
      trimText(payload.userNote, 70) ||
      `Bug on ${payload.page.title || new URL(payload.page.url).hostname}`,
    summary: `Issue observed on ${payload.page.url} (${payload.page.title}).`,
    stepsToReproduce: [
      `Open ${payload.page.url}`,
      payload.userNote
        ? `Follow the flow described by the reporter: ${trimText(payload.userNote, 140)}`
        : "Repeat the action that triggered the bug.",
      "Observe the failing behavior and compare it with the expected result."
    ],
    expectedBehavior:
      "The page should complete the user action without runtime errors or failed requests.",
    actualBehavior,
    severity
  })
}

function extractJsonObject(text: string) {
  const firstBrace = text.indexOf("{")
  const lastBrace = text.lastIndexOf("}")

  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("Groq response did not contain a JSON object")
  }

  return JSON.parse(text.slice(firstBrace, lastBrace + 1))
}

async function generateWithGroq(payload: BugCapturePayload) {
  const apiKey = process.env.GROQ_API_KEY

  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured")
  }

  const evidence = buildEvidenceSummary(payload)
  const response = await fetch(GROQ_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: DEFAULT_GROQ_MODEL,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content:
            "You turn browser bug capture evidence into a concise issue draft. Respond with JSON only using keys: title, summary, stepsToReproduce, expectedBehavior, actualBehavior, severity."
        },
        {
          role: "user",
          content: JSON.stringify({
            instructions: {
              tone: "concise",
              stepsLimit: 4,
              severityValues: ["low", "medium", "high"]
            },
            evidence
          })
        }
      ],
      response_format: {
        type: "json_object"
      }
    })
  })

  if (!response.ok) {
    throw new Error(`Groq returned ${response.status}`)
  }

  const data = (await response.json()) as {
    choices?: Array<{
      message?: {
        content?: string
      }
    }>
  }

  const content = data.choices?.[0]?.message?.content

  if (!content) {
    throw new Error("Groq returned an empty response")
  }

  return generatedIssueSchema.parse(extractJsonObject(content))
}

export async function generateIssueDraft(payload: BugCapturePayload) {
  const sanitizedPayload = redactBugCapturePayload(payload)

  try {
    const issue = await generateWithGroq(sanitizedPayload)
    return generatedIssueSchema.parse(issue)
  } catch {
    return buildFallbackIssue(sanitizedPayload)
  }
}
