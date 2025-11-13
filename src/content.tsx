import { createRoot } from "react-dom/client";
import HLSPlayer from "./HLSPlayer";

const link = document.createElement("link");
link.rel = "stylesheet";
link.href = chrome.runtime.getURL("index.css");
document.head.appendChild(link);

/**
 * Inject a script into the page context to expose the episode data
 * and make it available for our content script.
 */
function injectEpisodeReader() {
    const script = document.createElement("script");
    script.textContent = `
        (function() {
            function sendEpisode() {
                if (window.episode) {
                    window.postMessage({ type: "TUWEL_EPISODE", episode: window.episode }, "*");
                }
            }
            // send immediately if already available
            sendEpisode();
            // also send on load
            window.addEventListener("load", sendEpisode);
        })();
    `;
    document.documentElement.appendChild(script);
    script.remove();
}

/**
 * Wait for the episode data via message, or return immediately if already available.
 */
function listenEpisode(): Promise<any> {
    return new Promise((resolve) => {
        // already received?
        if ((window as any).TUWEL_EPISODE) {
            resolve((window as any).TUWEL_EPISODE);
            return;
        }

        // otherwise wait for the message
        function handler(event: MessageEvent) {
            if (event.source === window && event.data?.type === "TUWEL_EPISODE") {
                window.removeEventListener("message", handler);
                // cache so next call is immediate
                (window as any).TUWEL_EPISODE = event.data.episode;
                resolve(event.data.episode);
            }
        }
        window.addEventListener("message", handler);
    });
}

/**
 * Get the HLS playlist URL for the presentation stream.
 */
async function getPlaylistUrl() {
    injectEpisodeReader();
    const episode = await listenEpisode();
    console.log("Episode data:", episode);

    const presentation = episode.streams.find((s: any) => s.content === "presentation");
    if (!presentation) return null;

    const hlsStream = presentation.sources.hls.find((s: any) => s.master);
    return hlsStream?.src || null;
}

// Mount React
async function mountReactInParent(container: HTMLElement) {
    let playlistUrl = await getPlaylistUrl();

    const root = createRoot(container);

    // TODO: make watch together work over the background script?
    // TODO: allow passing a list of subtitles and "views" (cameras you can switch between) to the Player
    root.render(<HLSPlayer src={playlistUrl} />);
}

// Replace the existing player
function replaceOrDisablePlayer() {
    const player = document.getElementById("player-iframe");
    if (!player || !player.parentElement) return;

    const parent = player.parentElement;

    // Disable the existing player
    player.style.pointerEvents = "none";
    player.style.opacity = "0.5";
    player.setAttribute("data-disabled-by-extension", "true");

    // Remove custom aspect ratio style
    parent.style.removeProperty("--aspect-ratio");

    // Mount React player
    mountReactInParent(parent);
}

replaceOrDisablePlayer();