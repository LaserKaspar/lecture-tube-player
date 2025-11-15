const link = document.createElement("link");
link.rel = "stylesheet";
link.href = chrome.runtime.getURL("index.css");
document.head.appendChild(link);

let pagedata: { episode: any, tugether: string | null } = {
    episode: undefined,
    tugether: (() => {
        const params = new URLSearchParams(window.location.search);
        if (!params.get("tugether")) return null;
        return (params.get("id") ?? "") + (params.get("tugether") ?? "");
    })()
};

/**
 * Inject a script into the page context to expose `window.episode`.
 */
function injectEpisodeReader() {
    const script = document.createElement("script");
    script.textContent = `
        (function() {
            function sendEpisode() {
                if (window.episode) {
                    window.postMessage({ type: "SET_TUWEL_EPISODE_DATA_FROM_MAIN_PAGE", episode: window.episode }, "*");
                }
            }
            sendEpisode();
            window.addEventListener("load", sendEpisode);
        })();
    `;
    document.documentElement.appendChild(script);
    script.remove();
}

// Inject the episode reader immediately
injectEpisodeReader();

/**
 * Listen for requests from the iframe to send episode data.
 */
window.addEventListener("message", (event) => {
    // From the injected script that reads the episode on the current page.
    if (event.data?.type === "SET_TUWEL_EPISODE_DATA_FROM_MAIN_PAGE") {
        pagedata.episode = event.data.episode;
        console.log("Episode was found and set to", pagedata.episode);
        return
    }

    // From the iFrame
    // TODO: Also send party room
    if (event.data?.type === "REQUEST_PAGE_DATA") {
        // Attempt to read cached episode or fallback to window.episode
        if (pagedata.episode === undefined) {
            throw new Error("Page was not ready, and no episode is defined yet.")
        }
        console.log("Sending episode to iFrame", pagedata.episode);

        (event.source as Window)?.postMessage({ type: "SET_PAGE_DATA", data: { episode: pagedata.episode, tugether: pagedata.tugether } }, event.origin);
        // Cache for future requests
        (window as any).TUWEL_EPISODE = pagedata.episode;
        return
    }
});

/**
 * Inject an iframe controlled by the extension
 */
function injectIframe(container: HTMLElement) {
    const iframe = document.createElement("iframe");
    iframe.src = chrome.runtime.getURL("player-frame.html"); // loads extension HTML

    iframe.allowFullscreen = true;
    iframe.setAttribute("allow", "autoplay; fullscreen");

    iframe.style.aspectRatio = "16 / 9";
    iframe.style.width = "100%";

    container.appendChild(iframe);
}

/**
 * Replace the existing player by injecting the iframe
 */
function replaceOrDisablePlayer() {
    const player = document.getElementById("player-iframe");
    if (!player || !player.parentElement) return;

    // Remove custom aspect ratio style
    player.parentElement.style.removeProperty("--aspect-ratio");

    // Inject our iframe
    injectIframe(player.parentElement);

    // Disable the existing player
    player.remove()
}

replaceOrDisablePlayer();