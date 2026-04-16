import { useMemo, useState } from "react"
import {
  generatedIssueToMarkdown,
  redactBugCapturePayload,
  type BugCapturePayload,
  type ConsoleEvent,
  type GeneratedIssue,
  type NetworkFailure
} from "@repo/shared-types"

const API_BASE_URLS = ["http://localhost:4000", "http://localhost:4001"]
const INTERNAL_PAGE_PREFIXES = [
  "chrome://",
  "edge://",
  "about:",
  "chrome-extension://",
  "devtools://"
]

type BusyAction = "capture" | "generate" | "copy" | "github" | null
type FeedbackState =
  | {
      type: "success" | "error"
      message: string
    }
  | null
type ActiveTab = chrome.tabs.Tab & { id: number; windowId: number }
type PageContextResponse = {
  page: BugCapturePayload["page"]
  dom: BugCapturePayload["dom"]
  consoleEvents: BugCapturePayload["consoleEvents"]
  networkFailures: BugCapturePayload["networkFailures"]
}

function isInternalPage(url: string) {
  return INTERNAL_PAGE_PREFIXES.some((prefix) => url.startsWith(prefix))
}

function buildGithubIssueBody(issue: GeneratedIssue, capture: BugCapturePayload | null) {
  const markdown = generatedIssueToMarkdown(issue)

  if (!capture) {
    return markdown
  }

  const contextLines = [
    "",
    "## Capture Context",
    `- Page Title: ${capture.page.title}`,
    `- Page URL: ${capture.page.url}`,
    `- Viewport: ${capture.page.viewport}`,
    `- Selector Hint: ${capture.dom.selectorHint || "-"}`,
    `- Selected Text: ${capture.dom.selectedText || "-"}`,
    `- Console Events: ${capture.consoleEvents.length}`,
    `- Failed Requests: ${capture.networkFailures.length}`,
    `- Screenshot Included: ${capture.screenshotDataUrl ? "Yes" : "No"}`
  ]

  return `${markdown}\n${contextLines.join("\n")}`.trim()
}

function formatConsoleEvent(event: ConsoleEvent) {
  const typeLabel = event.type === "runtime" ? "Runtime" : "Console"
  return `${typeLabel}: ${event.message}`
}

function formatNetworkFailure(failure: NetworkFailure) {
  const statusLabel = failure.status === 0 ? "network error" : `HTTP ${failure.status}`
  return `${failure.method} ${failure.url} (${statusLabel})`
}

function readErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

async function getActiveTab(): Promise<ActiveTab> {
  const tabs = await chrome.tabs.query({
    active: true,
    currentWindow: true
  })

  const tab = tabs[0]

  if (!tab?.id || tab.windowId == null) {
    throw new Error("Could not read the active tab. Try focusing the page and reopening the side panel.")
  }

  return tab as ActiveTab
}

async function postJson<TResponse>(
  path: string,
  body: Record<string, unknown> | BugCapturePayload
): Promise<TResponse> {
  let lastError: Error | null = null

  for (const apiBaseUrl of API_BASE_URLS) {
    try {
      const response = await fetch(`${apiBaseUrl}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify(body)
      })

      if (!response.ok) {
        let detail = ""

        try {
          const errorBody = await response.json()
          detail = errorBody?.error ? `: ${errorBody.error}` : ""
        } catch {
          detail = ""
        }

        throw new Error(`API returned ${response.status}${detail}`)
      }

      return response.json() as Promise<TResponse>
    } catch (error) {
      lastError = error instanceof Error ? error : new Error("Failed to reach the API")

      if (lastError.message.startsWith("API returned")) {
        throw lastError
      }
    }
  }

  throw (
    lastError ??
    new Error(
      `Could not reach the API. Tried ${API_BASE_URLS.join(
        " and "
      )}. Start the API server on one of those ports.`
    )
  )
}

async function captureBug(userNote: string): Promise<BugCapturePayload> {
  const tab = await getActiveTab()
  const tabUrl = tab.url ?? ""

  if (!tabUrl || isInternalPage(tabUrl)) {
    throw new Error(
      "Bug capture only works on normal web pages. Open a regular site tab, then refresh it after reloading the extension."
    )
  }

  let pageContext: PageContextResponse | null = null

  try {
    pageContext = (await chrome.tabs.sendMessage(tab.id, {
      type: "GET_PAGE_CONTEXT"
    })) as PageContextResponse | null
  } catch {
    throw new Error(
      "The page bridge is not ready in this tab yet. Refresh the webpage once, then try Capture Bug again."
    )
  }

  if (!pageContext) {
    throw new Error("No data came back from the page bridge. Refresh the tab and try again.")
  }

  const screenshotDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: "png"
  })

  return redactBugCapturePayload({
    page: pageContext.page,
    dom: pageContext.dom,
    consoleEvents: pageContext.consoleEvents,
    networkFailures: pageContext.networkFailures,
    userNote,
    screenshotDataUrl
  })
}

async function generateIssue(payload: BugCapturePayload) {
  return postJson<GeneratedIssue>("/generate-issue", payload)
}

async function createGithubIssue(options: {
  owner: string
  repo: string
  token: string
  issue: GeneratedIssue
  capture: BugCapturePayload | null
}) {
  const { owner, repo, token, issue, capture } = options

  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-GitHub-Api-Version": "2022-11-28"
    },
    body: JSON.stringify({
      title: issue.title,
      body: buildGithubIssueBody(issue, capture)
    })
  })

  const responseBody = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(
      responseBody?.message ||
        `GitHub returned ${response.status}. Check the PAT and repository details.`
    )
  }

  return {
    url: responseBody?.html_url as string | undefined
  }
}

function Field(props: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: "text" | "password"
}) {
  return (
    <label style={{ display: "block", marginBottom: 12 }}>
      <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
        {props.label}
      </span>
      <input
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        placeholder={props.placeholder}
        type={props.type ?? "text"}
        style={{
          width: "100%",
          border: "1px solid #cbd5e1",
          borderRadius: 8,
          padding: "10px 12px",
          boxSizing: "border-box"
        }}
      />
    </label>
  )
}

function Section(props: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section
      style={{
        border: "1px solid #dbe4ee",
        borderRadius: 12,
        padding: 16,
        marginTop: 16,
        background: "#ffffff"
      }}>
      <h2 style={{ margin: 0, fontSize: 18 }}>{props.title}</h2>
      {props.subtitle ? (
        <p style={{ margin: "6px 0 0", color: "#475569", fontSize: 13 }}>{props.subtitle}</p>
      ) : null}
      <div style={{ marginTop: 14 }}>{props.children}</div>
    </section>
  )
}

function IndexSidePanel() {
  const [note, setNote] = useState("")
  const [capture, setCapture] = useState<BugCapturePayload | null>(null)
  const [issue, setIssue] = useState<GeneratedIssue | null>(null)
  const [busyAction, setBusyAction] = useState<BusyAction>(null)
  const [feedback, setFeedback] = useState<FeedbackState>(null)
  const [githubOwner, setGithubOwner] = useState("")
  const [githubRepo, setGithubRepo] = useState("")
  const [githubPat, setGithubPat] = useState("")

  const markdown = useMemo(
    () => (issue ? generatedIssueToMarkdown(issue) : ""),
    [issue]
  )

  const onCapture = async () => {
    setFeedback(null)
    setBusyAction("capture")

    try {
      const payload = await captureBug(note)
      setCapture(payload)
      setIssue(null)
      setFeedback({
        type: "success",
        message: "Bug capture updated. Review the evidence below, then generate an issue."
      })
    } catch (error) {
      setFeedback({
        type: "error",
        message: readErrorMessage(error, "Failed to capture bug details.")
      })
    } finally {
      setBusyAction(null)
    }
  }

  const onGenerateIssue = async () => {
    if (!capture) {
      setFeedback({
        type: "error",
        message: "Capture a bug first so the API has evidence to work with."
      })
      return
    }

    setFeedback(null)
    setBusyAction("generate")

    try {
      const nextIssue = await generateIssue(capture)
      setIssue(nextIssue)
      setFeedback({
        type: "success",
        message: "Issue draft generated. You can copy it as Markdown or send it to GitHub."
      })
    } catch (error) {
      setFeedback({
        type: "error",
        message: readErrorMessage(error, "Failed to generate the issue draft.")
      })
    } finally {
      setBusyAction(null)
    }
  }

  const onCopyMarkdown = async () => {
    if (!issue) {
      setFeedback({
        type: "error",
        message: "Generate an issue first before copying Markdown."
      })
      return
    }

    setFeedback(null)
    setBusyAction("copy")

    try {
      await navigator.clipboard.writeText(markdown)
      setFeedback({
        type: "success",
        message: "Markdown copied to your clipboard."
      })
    } catch {
      setFeedback({
        type: "error",
        message: "Copy failed. Your browser blocked clipboard access for this click."
      })
    } finally {
      setBusyAction(null)
    }
  }

  const onCreateGithubIssue = async () => {
    if (!issue) {
      setFeedback({
        type: "error",
        message: "Generate an issue before exporting to GitHub."
      })
      return
    }

    if (!githubOwner.trim() || !githubRepo.trim() || !githubPat.trim()) {
      setFeedback({
        type: "error",
        message: "Enter the GitHub owner, repository, and PAT before exporting."
      })
      return
    }

    setFeedback(null)
    setBusyAction("github")

    try {
      const result = await createGithubIssue({
        owner: githubOwner.trim(),
        repo: githubRepo.trim(),
        token: githubPat.trim(),
        issue,
        capture
      })

      setGithubPat("")
      setFeedback({
        type: "success",
        message: result.url
          ? `GitHub issue created: ${result.url}`
          : "GitHub issue created successfully."
      })
    } catch (error) {
      setFeedback({
        type: "error",
        message: readErrorMessage(error, "Failed to create the GitHub issue.")
      })
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #f8fafc 0%, #eef4ff 100%)",
        color: "#0f172a",
        fontFamily: '"Segoe UI", sans-serif',
        padding: 16,
        boxSizing: "border-box"
      }}>
      <header style={{ marginBottom: 16 }}>
        <p
          style={{
            display: "inline-block",
            margin: 0,
            padding: "4px 10px",
            borderRadius: 999,
            background: "#dbeafe",
            color: "#1d4ed8",
            fontSize: 12,
            fontWeight: 700
          }}>
          Privacy-first MVP
        </p>
        <h1 style={{ margin: "12px 0 8px", fontSize: 28 }}>Bug Reporter</h1>
        <p style={{ margin: 0, color: "#475569", lineHeight: 1.5 }}>
          Capture the current page, review the evidence, then export a clean issue draft.
          PATs stay in memory only and are cleared after a successful GitHub export.
        </p>
      </header>

      {feedback ? (
        <div
          style={{
            borderRadius: 10,
            padding: "12px 14px",
            marginBottom: 16,
            background: feedback.type === "success" ? "#dcfce7" : "#fee2e2",
            color: feedback.type === "success" ? "#166534" : "#991b1b",
            border:
              feedback.type === "success" ? "1px solid #86efac" : "1px solid #fca5a5"
          }}>
          {feedback.message}
        </div>
      ) : null}

      <Section
        title="1. Capture"
        subtitle="Collect page context, a screenshot, and recent telemetry from the active tab.">
        <label style={{ display: "block" }}>
          <span style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
            What went wrong?
          </span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Describe what you expected and what happened."
            rows={5}
            style={{
              width: "100%",
              border: "1px solid #cbd5e1",
              borderRadius: 10,
              padding: 12,
              boxSizing: "border-box",
              resize: "vertical"
            }}
          />
        </label>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
          <button onClick={onCapture} disabled={busyAction !== null}>
            {busyAction === "capture" ? "Capturing..." : "Capture Bug"}
          </button>
          <button onClick={onGenerateIssue} disabled={busyAction !== null || !capture}>
            {busyAction === "generate" ? "Generating..." : "Generate Issue"}
          </button>
          <button onClick={onCopyMarkdown} disabled={busyAction !== null || !issue}>
            {busyAction === "copy" ? "Copying..." : "Copy Markdown"}
          </button>
        </div>
      </Section>

      {capture ? (
        <Section
          title="2. Capture Preview"
          subtitle="This is the sanitized payload that will be sent to the local API.">
          <div style={{ display: "grid", gap: 10 }}>
            <div>
              <strong>Page:</strong> {capture.page.title}
            </div>
            <div>
              <strong>URL:</strong> {capture.page.url}
            </div>
            <div>
              <strong>Viewport:</strong> {capture.page.viewport}
            </div>
            <div>
              <strong>Selector Hint:</strong> {capture.dom.selectorHint || "-"}
            </div>
            <div>
              <strong>Selected Text:</strong> {capture.dom.selectedText || "-"}
            </div>
            <div>
              <strong>User Note:</strong> {capture.userNote || "-"}
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <h3 style={{ margin: "0 0 10px" }}>
              Console & Runtime Events ({capture.consoleEvents.length})
            </h3>
            {capture.consoleEvents.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {capture.consoleEvents.map((event) => (
                  <li key={`${event.type}-${event.timestamp}`} style={{ marginBottom: 8 }}>
                    {formatConsoleEvent(event)}
                    {event.stack ? (
                      <pre
                        style={{
                          margin: "6px 0 0",
                          padding: 8,
                          background: "#f8fafc",
                          borderRadius: 8,
                          overflowX: "auto",
                          whiteSpace: "pre-wrap"
                        }}>
                        {event.stack}
                      </pre>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, color: "#64748b" }}>
                No recent console or runtime errors were captured.
              </p>
            )}
          </div>

          <div style={{ marginTop: 16 }}>
            <h3 style={{ margin: "0 0 10px" }}>
              Failed Network Requests ({capture.networkFailures.length})
            </h3>
            {capture.networkFailures.length > 0 ? (
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {capture.networkFailures.map((failure) => (
                  <li key={`${failure.method}-${failure.url}-${failure.timestamp}`}>
                    {formatNetworkFailure(failure)}
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ margin: 0, color: "#64748b" }}>
                No failed network requests were captured.
              </p>
            )}
          </div>

          {capture.screenshotDataUrl ? (
            <div style={{ marginTop: 16 }}>
              <h3 style={{ margin: "0 0 10px" }}>Screenshot</h3>
              <img
                src={capture.screenshotDataUrl}
                alt="Bug capture screenshot"
                style={{
                  width: "100%",
                  border: "1px solid #cbd5e1",
                  borderRadius: 10
                }}
              />
            </div>
          ) : null}
        </Section>
      ) : null}

      {issue ? (
        <>
          <Section
            title="3. Issue Draft"
            subtitle="Generated from the current capture. Copy it or export it to GitHub.">
            <div style={{ display: "grid", gap: 10 }}>
              <div>
                <strong>Title:</strong> {issue.title}
              </div>
              <div>
                <strong>Summary:</strong> {issue.summary}
              </div>
              <div>
                <strong>Expected:</strong> {issue.expectedBehavior}
              </div>
              <div>
                <strong>Actual:</strong> {issue.actualBehavior}
              </div>
              <div>
                <strong>Severity:</strong> {issue.severity || "-"}
              </div>
              <div>
                <strong>Steps:</strong>
                <ol style={{ margin: "8px 0 0", paddingLeft: 20 }}>
                  {issue.stepsToReproduce.map((step, index) => (
                    <li key={`${step}-${index}`} style={{ marginBottom: 4 }}>
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Section>

          <Section
            title="4. Export to GitHub"
            subtitle="This export goes directly from the extension to GitHub. The PAT is never persisted.">
            <Field
              label="Repository Owner"
              value={githubOwner}
              onChange={setGithubOwner}
              placeholder="octocat"
            />
            <Field
              label="Repository Name"
              value={githubRepo}
              onChange={setGithubRepo}
              placeholder="bug-reporter"
            />
            <Field
              label="GitHub Personal Access Token"
              value={githubPat}
              onChange={setGithubPat}
              placeholder="github_pat_..."
              type="password"
            />

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button onClick={onCreateGithubIssue} disabled={busyAction !== null}>
                {busyAction === "github" ? "Creating Issue..." : "Create GitHub Issue"}
              </button>
              <button onClick={onCopyMarkdown} disabled={busyAction !== null}>
                {busyAction === "copy" ? "Copying..." : "Copy Markdown Again"}
              </button>
            </div>
          </Section>
        </>
      ) : null}
    </div>
  )
}

export default IndexSidePanel
