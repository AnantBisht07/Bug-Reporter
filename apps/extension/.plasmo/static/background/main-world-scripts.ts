import contentsTelemetryMain from "url:../../../contents/telemetry-main"
chrome.scripting.registerContentScripts([
  {"id":"contentsTelemetryMain","js":[contentsTelemetryMain.split("/").pop().split("?")[0]],"matches":["<all_urls>"],"runAt":"document_start","world":"MAIN"}
]).catch(_ => {})
