import { createRoot } from "react-dom/client";
import { createRef } from 'react';
import HLSPlayer, { PlayerHandle, useExtensionStorageState } from "./HLSPlayer";
import { io } from 'socket.io-client';
import { Episode } from "./types/episode";

/**
 * Get the HLS playlist URL and subtitle URL from the page
 * by listening to the content script’s injected episode data.
 */
async function getPlayerParameters(): Promise<{ hlsStreams: { desc: string; url: string }[] | undefined; subtitles: { id: any; name: string; url: string; }[] | undefined; roomCode: string | null; videoid: string }> {
    console.log("Fetching Episode Data");
    // Ask the content script to inject episode data if not already available
    window.parent.postMessage({ type: "REQUEST_PAGE_DATA" }, "*");

    // Wait for episode data via postMessage
    const data: { episode: Episode, tugether: string | null, playerid: string } = await new Promise((resolve) => {
        function handler(event: MessageEvent) {

            if (event.data?.type === "SET_PAGE_DATA") {
                window.removeEventListener("message", handler);
                resolve(event.data.data);
            }
        }
        window.addEventListener("message", handler);
    });

    if (!data.episode) return { hlsStreams: undefined, subtitles: undefined, roomCode: null, videoid: "" };

    console.log(data);

    // Collect all master HLS streams with content as description
    const hlsStreams = data.episode.streams
        .map((s: any) => {
            const masterHls = s.sources?.hls?.find((src: any) => src.master);
            if (!masterHls) return null;
            return {
                desc: s.content, // e.g., "presentation", "presenter"
                url: masterHls.src
            };
        })
        .filter(Boolean) as { desc: string; url: string }[];

    // Find a VTT subtitle track (if available)
    const compatibleSubtitles = data.episode.captions?.filter((c: any) => c.format === "vtt");
    const subtitles = compatibleSubtitles.map((v) => {
        return {
            id: v.lang,
            name: v.text,
            url: v.url
        }
    });

    return { hlsStreams, subtitles, roomCode: data.tugether, videoid: data.playerid };
}

let lastMouseEventSent = 0;

(async function initSelf() {
    const rootElement = document.getElementById("react-root")!;

    const reactRoot = createRoot(rootElement);
    const playerRef = createRef<PlayerHandle>();

    const { hlsStreams, subtitles, roomCode, videoid } = await getPlayerParameters();
    if (!hlsStreams) throw new Error("Could not determine a playlist url.");

    console.log("VideoID", videoid);
    reactRoot.render(<HLSPlayer ref={playerRef} onSeek={onSeek} src={hlsStreams} subtitles={subtitles} videoid={videoid} storageType={useExtensionStorageState} />);
    console.log("Rendered Player");

    let contentWidth: number;
    let contentHeight: number;

    // Connect Socket.IO in iframe (CSP-free)
    const socket = io(process.env.WATCHTOGETHER);

    function onSeek(playing: boolean, progress: number, speed: number) {
        console.log("Seek event:", playing, progress, speed);
        // TODO: Sync Progress to WebStorage
        if (roomCode) {
            socket.emit('distribute-seek', { playing, progress, speed });
        }
    }

    function onMouseMove(e: MouseEvent) {
        const now = performance.now();
        if (now - lastMouseEventSent < 33) return; // ~30fps
        lastMouseEventSent = now;

        const video = playerRef.current?.videoRef;

        if (!video) {
            throw new Error('No video tag found in parent');
        }

        // Video element on screen
        const rect = video.getBoundingClientRect();
        const clientX = e.clientX - rect.left;
        const clientY = e.clientY - rect.top;

        // Aspect ratio of the video content
        const videoAspect = video.videoWidth / video.videoHeight;
        const rectAspect = rect.width / rect.height;

        contentWidth = rect.width;
        contentHeight = rect.height;
        let offsetX = 0;
        let offsetY = 0;

        // Letterboxing/pillarboxing correction
        if (rectAspect > videoAspect) {
            // Pillarbox: element is wider than video
            contentHeight = rect.height;
            contentWidth = rect.height * videoAspect;
            offsetX = (rect.width - contentWidth) / 2;
        } else {
            // Letterbox: element is taller than video
            contentWidth = rect.width;
            contentHeight = rect.width / videoAspect;
            offsetY = (rect.height - contentHeight) / 2;
        }

        // Coordinates relative to actual video content
        const x = clientX - offsetX;
        const y = clientY - offsetY;

        // Percentages relative to center of video
        const xPercent = ((x - contentWidth / 2) / contentWidth) * 100;
        const yPercent = ((y - contentHeight / 2) / contentHeight) * 100;

        console.log(xPercent, yPercent);
        socket.emit('distribute-cursor', { x: xPercent, y: yPercent });
    }

    if (roomCode) {
        document.addEventListener("mousemove", onMouseMove);

        socket.on('connect', () => {
            console.log('Connected to socket server:', socket.id);

            socket.emit('join-room', roomCode, (err: any, response: { playing: boolean, progress: number, speed: number }[]) => {
                if (err) {
                    throw err;
                } else {
                    const data = response[0];
                    console.log("Recieved current progress:", data);
                    playerRef.current?.setProgress(data.playing, data.progress, data.speed);
                }
            });
        });

        socket.on("distribute-cursor", (data: { id: string, x: number, y: number }) => {
            console.log("Received cursor from server:", data);

            placeObject(data.id, data.x, data.y, playerRef.current?.containerRef!, contentWidth, contentHeight);
        });

        socket.on("distribute-seek", (data) => {
            console.log("Received seek from server:", data);

            if (playerRef.current === null) throw new Error("playerRef not set");

            playerRef.current.setProgress(data.playing, data.progress, data.speed);
        });

        socket.on('user-joined', (data) => {
            console.log('Received user-joined event with data:', data);
            // Respond or handle as needed
        });

        socket.on('ask-progress', async (data, callback) => {
            if (playerRef.current) {
                const progress = await playerRef.current.getProgress();
                console.log('Sending Progress', progress);
                callback(progress);
            }
        });
    }
})();

const cursorPool: Record<string, HTMLElement> = {};
const cursorHideTimers: Record<string, number> = {};

function createPooledElement(id: string, parent: HTMLElement): HTMLElement {
    const el = document.createElement("div");
    el.id = `pooled-${id}`;
    el.style.position = "absolute";
    el.style.pointerEvents = "none";
    el.style.width = "20px";
    el.style.height = "20px";
    el.style.borderRadius = "50%";
    el.style.transform = "translate(-50%, -50%)";
    el.style.borderWidth = "2px"

    el.style.transition = "left 30ms linear, top 30ms linear";

    const rand = seededRandomFromString(id);
    const hue = Math.floor(rand() * 360);
    el.style.background = `hsla(${hue}, 80%, 60%, 0.2)`;
    el.style.borderColor = `hsla(${hue}, 80%, 60%, 0.6)`;

    parent.appendChild(el);
    return el;
}

function seededRandomFromString(str: string) {
    let seed = 0;
    for (let i = 0; i < str.length; i++) {
        seed = (seed * 31 + str.charCodeAt(i)) >>> 0;
    }
    return mulberry32(seed);
}

// deterministic random color for each user, synced for all users
function mulberry32(seed: number) {
    return function () {
        seed |= 0;
        seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

function placeObject(id: string, xPercent: number, yPercent: number, parent: HTMLElement, contentWidth: number, contentHeight: number) {
    // Get or create element
    let el = cursorPool[id];
    if (!el) {
        el = createPooledElement(id, parent);
        cursorPool[id] = el;
    }

    // Show again when moved
    el.style.opacity = "1";

    // parentRect is the parent container of the video
    const parentRect = parent.getBoundingClientRect();

    // Scale percentages relative to video content
    const cursorX = parentRect.left + parentRect.width / 2 + (xPercent / 100) * contentWidth;
    const cursorY = parentRect.top + parentRect.height / 2 + (yPercent / 100) * contentHeight;

    el.style.left = `${cursorX}px`;
    el.style.top = `${cursorY}px`;

    // Reset hide timer
    if (cursorHideTimers[id]) {
        clearTimeout(cursorHideTimers[id]);
    }

    cursorHideTimers[id] = window.setTimeout(() => {
        el.style.opacity = "0"; // hide
    }, 2000);
}