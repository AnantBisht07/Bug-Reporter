export interface ConsoleEvent {
  type: "log" | "warn" | "error" | "runtime"
  message: string
  timestamp: number
  stack?: string
}

export interface NetworkFailure {
  method: string
  url: string
  status: number
  timestamp: number
}

export interface DomContext {
  selectedText?: string
  selectorHint?: string
}

export interface PageMetadata {
  url: string
  title: string
  viewport: string
  userAgent: string
}

export interface BugCapturePayload {
  page: PageMetadata
  dom: DomContext
  consoleEvents: ConsoleEvent[]
  networkFailures: NetworkFailure[]
  userNote: string
  screenshotDataUrl?: string
}
