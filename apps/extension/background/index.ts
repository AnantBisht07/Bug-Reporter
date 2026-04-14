export {};

chrome.runtime.onInstalled.addListener(()=> {
    chrome.sidePanel.setPanelBehavior({
        openPanelOnActionClick: true
    });
});


//When the extension is installed, it tells Chrome:
//when the user clicks the extension icon, open the side panel
//That is the first UX behavior you need.