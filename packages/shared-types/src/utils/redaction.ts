import type {
  BugCapturePayload,
  ConsoleEvent,
  NetworkFailure
} from "../types/capture.js"

const TEXT_REDACTIONS: Array<[RegExp, string]> = [
  [/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]"],
  [/\bBearer\s+[A-Za-z0-9._-]+\b/gi, "Bearer [REDACTED]"],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, "[REDACTED_GITHUB_TOKEN]"],
  [/\b[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\b/g, "[REDACTED_JWT]"],
  [/\b(?:sk|rk|pk)_(?:live|test)?[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_API_KEY]"],
  [/\b(password|passwd|pwd|secret|token|api[_-]?key)\s*[:=]\s*([^\s,;]+)/gi, "$1=[REDACTED]"],
  [/([?&](?:token|access_token|apikey|api_key|key|secret|password)=)[^&]+/gi, "$1[REDACTED]"]
]

export function redactText(value?: string | null): string | undefined {
  if (!value) {
    return undefined
  }

  return TEXT_REDACTIONS.reduce(
    (redacted, [pattern, replacement]) => redacted.replace(pattern, replacement),
    value
  )
}

export function redactUrl(url: string): string {
  return redactText(url) ?? url
}

export function redactConsoleEvent(event: ConsoleEvent): ConsoleEvent {
  return {
    ...event,
    message: redactText(event.message) ?? event.message,
    stack: redactText(event.stack)
  }
}

export function redactNetworkFailure(failure: NetworkFailure): NetworkFailure {
  return {
    ...failure,
    url: redactUrl(failure.url)
  }
}

export function redactBugCapturePayload(payload: BugCapturePayload): BugCapturePayload {
  return {
    ...payload,
    page: {
      ...payload.page,
      url: redactUrl(payload.page.url),
      title: redactText(payload.page.title) ?? payload.page.title
    },
    dom: {
      ...payload.dom,
      selectedText: redactText(payload.dom.selectedText),
      selectorHint: redactText(payload.dom.selectorHint)
    },
    consoleEvents: payload.consoleEvents.map(redactConsoleEvent),
    networkFailures: payload.networkFailures.map(redactNetworkFailure),
    userNote: redactText(payload.userNote) ?? payload.userNote
  }
}
