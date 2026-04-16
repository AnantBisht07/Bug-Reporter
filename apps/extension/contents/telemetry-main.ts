import type { PlasmoCSConfig } from "plasmo"

const TELEMETRY_SOURCE = "bug-reporter:telemetry"
const STACK_LINE_LIMIT = 6
const MESSAGE_LENGTH_LIMIT = 500

type TelemetryWindow = Window &
  typeof globalThis & {
    __bugReporterTelemetryInstalled__?: boolean
  }

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  run_at: "document_start",
  world: "MAIN"
}

function postTelemetryMessage(payload: unknown) {
  window.postMessage(
    {
      source: TELEMETRY_SOURCE,
      payload
    },
    "*"
  )
}

function trimStack(stack?: string | null) {
  if (!stack) {
    return undefined
  }

  return stack
    .split("\n")
    .slice(0, STACK_LINE_LIMIT)
    .join("\n")
    .trim()
}

function serializeErrorLike(value: unknown) {
  if (value instanceof Error) {
    return {
      message: value.message || value.name,
      stack: trimStack(value.stack)
    }
  }

  if (typeof value === "string") {
    return {
      message: value
    }
  }

  try {
    return {
      message: JSON.stringify(value)
    }
  } catch {
    return {
      message: String(value)
    }
  }
}

function formatConsoleMessage(args: unknown[]) {
  const serialized = args.map(serializeErrorLike)
  const message = serialized
    .map((entry) => entry.message)
    .join(" ")
    .slice(0, MESSAGE_LENGTH_LIMIT)

  const stack = serialized.find((entry) => entry.stack)?.stack

  return {
    message,
    stack
  }
}

function recordConsoleEvent(type: "error" | "runtime", message: string, stack?: string) {
  postTelemetryMessage({
    type: "console-event",
    event: {
      type,
      message,
      stack,
      timestamp: Date.now()
    }
  })
}

function recordNetworkFailure(method: string, url: string, status: number) {
  postTelemetryMessage({
    type: "network-failure",
    failure: {
      method,
      url,
      status,
      timestamp: Date.now()
    }
  })
}

function installConsolePatch() {
  const originalConsoleError = console.error.bind(console)

  console.error = (...args: unknown[]) => {
    const { message, stack } = formatConsoleMessage(args)
    recordConsoleEvent("error", message, stack)
    originalConsoleError(...args)
  }
}

function installRuntimeErrorListeners() {
  window.addEventListener("error", (event) => {
    const errorLike = serializeErrorLike(event.error ?? event.message)

    recordConsoleEvent(
      "runtime",
      errorLike.message || "Unhandled runtime error",
      errorLike.stack
    )
  })

  window.addEventListener("unhandledrejection", (event) => {
    const errorLike = serializeErrorLike(event.reason)

    recordConsoleEvent(
      "runtime",
      errorLike.message || "Unhandled promise rejection",
      errorLike.stack
    )
  })
}

function installFetchPatch() {
  const originalFetch = window.fetch.bind(window)

  window.fetch = async (...args) => {
    const [input, init] = args
    const request = input instanceof Request ? input : undefined
    const method = (init?.method || request?.method || "GET").toUpperCase()
    const url = typeof input === "string" ? input : request?.url || String(input)

    try {
      const response = await originalFetch(...args)

      if (!response.ok) {
        recordNetworkFailure(method, url, response.status)
      }

      return response
    } catch (error) {
      recordNetworkFailure(method, url, 0)
      throw error
    }
  }
}

function installXhrPatch() {
  const originalOpen: (
    this: XMLHttpRequest,
    method: string,
    url: string,
    async?: boolean,
    user?: string,
    password?: string
  ) => void = XMLHttpRequest.prototype.open
  const originalSend = XMLHttpRequest.prototype.send

  XMLHttpRequest.prototype.open = function patchedOpen(
    method: string,
    url: string | URL,
    async = true,
    user?: string | null,
    password?: string | null
  ) {
    ;(this as XMLHttpRequest & { __bugReporterRequestMeta__?: { method: string; url: string } })
      .__bugReporterRequestMeta__ = {
      method: method.toUpperCase(),
      url: String(url)
    }

    return originalOpen.call(
      this,
      method,
      String(url),
      Boolean(async),
      user ?? undefined,
      password ?? undefined
    )
  }

  XMLHttpRequest.prototype.send = function patchedSend(body?: Document | XMLHttpRequestBodyInit | null) {
    this.addEventListener("loadend", () => {
      const requestMeta = (
        this as XMLHttpRequest & {
          __bugReporterRequestMeta__?: { method: string; url: string }
        }
      ).__bugReporterRequestMeta__

      if (!requestMeta) {
        return
      }

      if (this.status >= 400 || this.status === 0) {
        recordNetworkFailure(requestMeta.method, requestMeta.url, this.status)
      }
    })

    return originalSend.call(this, body)
  }
}

const telemetryWindow = window as TelemetryWindow

if (!telemetryWindow.__bugReporterTelemetryInstalled__) {
  telemetryWindow.__bugReporterTelemetryInstalled__ = true
  installConsolePatch()
  installRuntimeErrorListeners()
  installFetchPatch()
  installXhrPatch()
}
