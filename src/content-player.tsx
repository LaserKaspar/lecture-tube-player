import { icon } from "@fortawesome/fontawesome-svg-core";
import { faShareNodes } from "@fortawesome/free-solid-svg-icons";

const link = document.createElement("link");
link.rel = "stylesheet";
link.href = chrome.runtime.getURL("index.css");
document.head.appendChild(link);

let resolveEpisode: (value: any) => void;
const episodePromise = new Promise((resolve) => {
    resolveEpisode = resolve;
});

let pagedata: { episode: Promise<any>, tugether: string | null } = {
    episode: episodePromise,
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
    script.src = browser.runtime.getURL("episode-injector.js");
    script.onload = function() {
        script.remove();
    };
    document.documentElement.appendChild(script);
}

// Inject the episode reader immediately
injectEpisodeReader();

/**
 * Listen for requests from the iframe to send episode data.
 */
window.addEventListener("message", async (event) => {
    // From the injected script that reads the episode on the current page.
    if (event.data?.type === "SET_TUWEL_EPISODE_DATA_FROM_MAIN_PAGE") {
        pagedata.episode = event.data.episode;
        resolveEpisode(event.data.episode);
        console.log("Episode was found and set to", pagedata.episode);
        return
    }

    // pagedata request from injected iframe
    if (event.data?.type === "REQUEST_PAGE_DATA") {
        try {
            // Falls die Episode noch nicht da ist, kurz darauf warten (max. 5 Sek.)
            if (pagedata.episode instanceof Promise) {
                console.log("Waiting for episode data to become available...");
                pagedata.episode = await Promise.race([
                    pagedata.episode,
                    new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 5000))
                ]);
            }
        } catch (err) {
            console.error("Page was not ready, and no episode is defined in time.", pagedata);
            return;
        }

        console.log("Sending pagedata to iframe", pagedata.episode);
        
        const url = new URL(window.location.href);
        const pageId = url.searchParams.get('id');
        const episodeId = url.searchParams.get('e');

        (event.source as Window)?.postMessage({ type: "SET_PAGE_DATA", data: { episode: pagedata.episode, tugether: pagedata.tugether, playerid: `${pageId}-${episodeId}` } }, event.origin);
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

function injectShareButton(container: HTMLElement) {
    const button = document.createElement("button");

    button.appendChild(icon(faShareNodes).node[0]);
    button.appendChild(document.createTextNode(" Watchtogether"));

    button.style.padding = "0.5rem 1rem";
    button.style.borderRadius = "4px";
    button.style.cursor = "pointer";
    button.style.color = "white";
    button.style.backgroundColor = "black";
    button.style.margin = "10px 10px 0px 0px"

    button.addEventListener("click", async () => {
        const key = Math.random().toString(36).substring(2, 10);

        const url = new URL(window.location.href);
        url.searchParams.set("tugether", key);
        try {
            await navigator.clipboard.writeText(url.toString());
            button.textContent = "Copied!";
        } catch (err) {
            console.error("Failed to copy URL:", err);
            button.textContent = "Failed to Copy...";
        }
        window.location.href = url.toString();
    });

    container.appendChild(button);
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
    injectShareButton(player.parentElement);

    // Disable the existing player
    player.remove()
}

replaceOrDisablePlayer();