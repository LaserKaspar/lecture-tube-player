import { createRoot } from "react-dom/client";
import { createRef, type RefObject } from 'react';
import HLSPlayer, { PlayerHandle } from "./HLSPlayer";
import { io } from 'socket.io-client';
import { Caption, Episode } from "./types/episode";

/**
 * Get the HLS playlist URL and subtitle URL from the page
 * by listening to the content script’s injected episode data.
 */
async function getPlayerParameters(): Promise<{ hlsStreams: { desc: string; url: string }[] | undefined; subtitles: { id: any; name: string; url: string; }[] | undefined; roomCode: string | null }> {
    console.log("Fetching Episode Data");
    // Ask the content script to inject episode data if not already available
    window.parent.postMessage({ type: "REQUEST_PAGE_DATA" }, "*");

    // Wait for episode data via postMessage
    const data: { episode: Episode, tugether: string | null } = await new Promise((resolve) => {
        function handler(event: MessageEvent) {

            if (event.data?.type === "SET_PAGE_DATA") {
                window.removeEventListener("message", handler);
                resolve(event.data.data);
            }
        }
        window.addEventListener("message", handler);
    });

    if (!data.episode) return { hlsStreams: undefined, subtitles: undefined, roomCode: null };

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

    return { hlsStreams, subtitles, roomCode: data.tugether };
}

(async function mountPlayer() {
    const root = createRoot(document.getElementById("react-root")!);
    const playerRef = createRef<PlayerHandle>();

    const { hlsStreams, subtitles, roomCode } = await getPlayerParameters();
    if (!hlsStreams) throw new Error("Could not determine a playlist url.");

    root.render(<HLSPlayer ref={playerRef} onSeek={onSeek} src={hlsStreams} subtitles={subtitles} />);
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