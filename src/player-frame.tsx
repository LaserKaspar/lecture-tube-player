import { createRoot } from "react-dom/client";
import { createRef, type RefObject } from 'react';
import HLSPlayer, { PlayerHandle } from "./HLSPlayer";
import { io } from 'socket.io-client';

/**
 * Get the HLS playlist URL and subtitle URL from the page
 * by listening to the content script’s injected episode data.
 */
async function getPlayerParameters(): Promise<{ hlsUrl: string | undefined; subtitleUrl: string | undefined; roomCode: string | null }> {
    console.log("Fetching Episode Data");
    // Ask the content script to inject episode data if not already available
    window.parent.postMessage({ type: "REQUEST_PAGE_DATA" }, "*");

    // Wait for episode data via postMessage
    const data: { episode: any, tugether: string | null } = await new Promise((resolve) => {
        function handler(event: MessageEvent) {

            if (event.data?.type === "SET_PAGE_DATA") {
                window.removeEventListener("message", handler);
                resolve(event.data.data);
            }
        }
        window.addEventListener("message", handler);
    });

    if (!data.episode) return { hlsUrl: undefined, subtitleUrl: undefined, roomCode: undefined };

    console.log(data);

    // Find the presentation stream
    const presentation = data.episode.streams.find((s: any) => s.content === "presentation");
    const hlsStream = presentation?.sources?.hls?.find((s: any) => s.master);
    const hlsUrl = hlsStream?.src || undefined;

    // Find a VTT subtitle track (if available)
    const subtitle = data.episode.captions?.find((c: any) => c.format === "vtt");
    const subtitleUrl = subtitle?.url || undefined;

    return { hlsUrl, subtitleUrl, roomCode: data.tugether };
}

(async function mountPlayer() {
    const root = createRoot(document.getElementById("react-root")!);
    const playerRef = createRef<PlayerHandle>();

    const { hlsUrl, subtitleUrl, roomCode } = await getPlayerParameters();
    if (!hlsUrl) throw new Error("Could not determine a playlist url.");

    root.render(<HLSPlayer ref={playerRef} onSeek={onSeek} src={hlsUrl} subtitles={subtitleUrl} />);
    console.log("Rendered Player");

    // Connect Socket.IO in iframe (CSP-free)
    const socket = io(process.env.WATCHTOGETHER);

    function onSeek(playing: boolean, progress: number, speed: number) {
        console.log("Seek event:", playing, progress, speed);
        if (roomCode) {
            socket.emit('distribute-seek', { playing, progress, speed });
        }
    }

    if (roomCode) {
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