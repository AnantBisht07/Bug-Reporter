chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "PING_PAGE"){
        sendResponse({
            ok: true,
            title: document.title,
            url: window.location.href
        });
        return true;
    }

    return false;
})

/*
this content script is just a minimal proof that:
the extension can talk to the active webpage
the content script can return page info
*/