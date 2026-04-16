import type { PlasmoCSConfig } from "plasmo"
import type { ConsoleEvent, NetworkFailure } from "@repo/shared-types"

const TELEMETRY_SOURCE = "bug-reporter:telemetry"
const MAX_RECENT_EVENTS = 8

const recentConsoleEvents: ConsoleEvent[] = []
const recentNetworkFailures: NetworkFailure[] = []

export const config: PlasmoCSConfig = {
  matches: ["<all_urls>"],
  run_at: "document_start"
}

function pushRecentEvent<T>(store: T[], value: T) {
  store.push(value)

  if (store.length > MAX_RECENT_EVENTS) {
    store.splice(0, store.length - MAX_RECENT_EVENTS)
  }
}

function getSelectorHint(): string | undefined {
  const activeElement = document.activeElement

  if (!activeElement || !(activeElement instanceof HTMLElement)) {
    return undefined
  }

  const idPart = activeElement.id ? `#${activeElement.id}` : ""
  const classPart =
    activeElement.classList.length > 0
      ? `.${Array.from(activeElement.classList).slice(0, 2).join(".")}`
      : ""

  return `${activeElement.tagName.toLowerCase()}${idPart}${classPart}`
}

function getPageContext() {
  return {
    page: {
      url: window.location.href,
      title: document.title,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      userAgent: navigator.userAgent
    },
    dom: {
      selectedText: window.getSelection()?.toString() || undefined,
      selectorHint: getSelectorHint()
    },
    consoleEvents: [...recentConsoleEvents].sort((a, b) => b.timestamp - a.timestamp),
    networkFailures: [...recentNetworkFailures].sort((a, b) => b.timestamp - a.timestamp)
  }
}

window.addEventListener("message", (event) => {
  if (event.source !== window || !event.data || event.data.source !== TELEMETRY_SOURCE) {
    return
  }

  const payload = event.data.payload

  if (payload?.type === "console-event" && payload.event) {
    pushRecentEvent(recentConsoleEvents, payload.event as ConsoleEvent)
  }

  if (payload?.type === "network-failure" && payload.failure) {
    pushRecentEvent(recentNetworkFailures, payload.failure as NetworkFailure)
  }
})

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "GET_PAGE_CONTEXT") {
    sendResponse(getPageContext())
    return true
  }

  if (message?.type === "PING_PAGE") {
    sendResponse({
      ok: true,
      title: document.title,
      url: window.location.href
    })

    return true
  }

  return false
})
