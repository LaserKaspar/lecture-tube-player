import { createRoot } from "react-dom/client";
import { createRef, type RefObject } from 'react';
import HLSPlayer, { PlayerHandle } from "./HLSPlayer";
import { io, Socket } from 'socket.io-client';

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
 * Get the HLS playlist URL and subtitles (if available).
 */
async function getPlaylistUrl(): Promise<{ hlsUrl: string | undefined; subtitleUrl: string | undefined; }> {
    injectEpisodeReader();
    const episode = await listenEpisode();
    console.log("Episode data:", episode);

    const presentation = episode.streams.find((s) => s.content === "presentation");
    if (!presentation) return { hlsUrl: undefined, subtitleUrl: undefined };

    const hlsStream = presentation.sources.hls.find((s) => s.master);
    const hlsUrl = hlsStream?.src || null;

    // Find a VTT subtitle track (if available)
    const subtitle =
        episode.captions?.find((c) => c.format === "vtt") || null;
    const subtitleUrl = subtitle?.url || null;

    return { hlsUrl, subtitleUrl };
}

// Mount React
async function mountReactInParent(container: HTMLElement) {
    let { hlsUrl, subtitleUrl } = await getPlaylistUrl();

    const root = createRoot(container);

    if (!hlsUrl)
        throw new Error("Could not determine a playlist url.");

    const playerRef = createRef<PlayerHandle>();

    const socket = connectSocketIO(playerRef, "default room");

    function onSeek(playing: boolean, progress: number, speed: number) {
        console.log(playing, progress, speed);
        socket?.emit('distribute-seek', { playing: playing, progress: progress, speed: speed });
    }

    // TODO: allow passing a list of subtitles and "views" (cameras you can switch between) to the Player
    root.render(<HLSPlayer ref={playerRef} onSeek={onSeek} src={hlsUrl} subtitles={subtitleUrl} />);
}

function connectSocketIO(playerRef: RefObject<PlayerHandle | null>, watchparty: string) {
    const socketConnection = io("http://localhost:3001");

    if (watchparty) {
        socketConnection.on('connect', () => {
            console.log('Connected to socket server:', socketConnection.id);

            socketConnection.emit('join-room', watchparty, (err: any, response: { playing: boolean, progress: number, speed: number }[]) => {
                if (err) {
                    throw err;
                } else {
                    const data = response[0];
                    console.log("Recieved current progress:", data);
                    playerRef.current?.setProgress(data.playing, data.progress, data.speed);
                }
            });
        });

        socketConnection.on('user-joined', (data) => {
            console.log('Received user-joined event with data:', data);
            // Respond or handle as needed
        });

        socketConnection.on('ask-progress', async (data, callback) => {
            if (playerRef.current) {
                const progress = await playerRef.current.getProgress();
                console.log('Sending Progress', progress);
                callback(progress);
            }
        });

        socketConnection.on('distribute-seek', (data) => {
            console.log('Received distribute-seek event with data:', data);
            playerRef.current?.setProgress(data.playing, data.progress, data.speed)
        });
    }

    return socketConnection;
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