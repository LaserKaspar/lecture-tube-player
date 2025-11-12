import { createRoot } from "react-dom/client";
import HLSPlayer from "./HLSPlayer";

const link = document.createElement("link");
link.rel = "stylesheet";
link.href = chrome.runtime.getURL("index.css");
document.head.appendChild(link);

// Inject a script that runs in page context
function injectPageScript() {
    const script = document.createElement("script");
    script.textContent = `
        (function() {
            // Expose a function on window to get the HLS playlist
            window.getTUWELPlaylist = async function() {
                if (!window.episode) return null;
                const presentation = window.episode.streams.find(s => s.content === "presentation");
                if (!presentation) return null;
                const hlsStream = presentation.sources.hls.find(s => s.master);
                return hlsStream?.src || null;
            };

            // If the episode is already loaded, notify the extension
            if (window.episode) {
                window.postMessage({ type: "TUWEL_EPISODE_READY" }, "*");
            } else {
                window.addEventListener("load", () => {
                    if (window.episode) {
                        window.postMessage({ type: "TUWEL_EPISODE_READY" }, "*");
                    }
                });
            }
        })();
    `;
    document.documentElement.appendChild(script);
    script.remove();
}

// Listen for the page to signal that episode data is ready
function listenEpisodeReady(): Promise<void> {
    return new Promise(resolve => {
        function handler(event: MessageEvent) {
            if (event.source === window && event.data?.type === "TUWEL_EPISODE_READY") {
                window.removeEventListener("message", handler);
                resolve();
            }
        }
        window.addEventListener("message", handler);
    });
}

// Get the playlist URL by calling the page function
async function getPlaylistUrlFromPage(): Promise<string | null> {
    await listenEpisodeReady();
    return await new Promise(resolve => {
        // Run in page context via a temporary injected script
        const script = document.createElement("script");
        script.textContent = `
            (async () => {
                const src = await window.getTUWELPlaylist?.();
                window.postMessage({ type: "TUWEL_PLAYLIST_URL", src }, "*");
            })();
        `;
        document.documentElement.appendChild(script);
        script.remove();

        function handler(event: MessageEvent) {
            if (event.source === window && event.data?.type === "TUWEL_PLAYLIST_URL") {
                window.removeEventListener("message", handler);
                resolve(event.data.src);
            }
        }
        window.addEventListener("message", handler);
    });
}

// Mount React
async function mountReactInParent(container: HTMLElement) {
    let playlistUrl = await getPlaylistUrlFromPage();

    const root = createRoot(container);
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

injectPageScript();
replaceOrDisablePlayer();