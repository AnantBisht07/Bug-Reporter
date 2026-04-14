import { useState } from "react"

function IndexSidePanel() {
  const [pageInfo, setPageInfo] = useState<{
    title: string
    url: string
  } | null>(null)

  const pingPage = async () => {
    const tabs = await chrome.tabs.query({
      active: true,
      currentWindow: true
    })

    const tabId = tabs[0]?.id

    if (!tabId) {
      return
    }

    const response = await chrome.tabs.sendMessage(tabId, {
      type: "PING_PAGE"
    })

    setPageInfo({
      title: response.title,
      url: response.url
    })
  }

  return (
    <div style={{ fontFamily: "sans-serif", padding: 16 }}>
      <h1>Bug Reporter</h1>
      <p>Phase 3: Extension skeleton is working.</p>

      <button onClick={pingPage}>Ping Current Page</button>

      {pageInfo ? (
        <div style={{ marginTop: 16 }}>
          <p>
            <strong>Title:</strong> {pageInfo.title}
          </p>
          <p>
            <strong>URL:</strong> {pageInfo.url}
          </p>
        </div>
      ) : null}
    </div>
  )
}

export default IndexSidePanel