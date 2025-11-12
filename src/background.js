chrome.runtime.onMessage.addListener(async (msg, sender, sendResponse) => {
    if (msg.type === "fetch-segment") {
        const resp = await fetch(msg.url);
        const blob = await resp.blob();
        sendResponse({ blobUrl: URL.createObjectURL(blob) });
    }
    return true;
});