"use client";
import React, {
    useRef,
    useEffect,
    useState,
    forwardRef,
    useImperativeHandle,
    MouseEventHandler,
} from "react";
import { FaPlay, FaPause, FaExpand, FaCompress, FaVolumeUp } from "react-icons/fa";
import Hls from "hls.js";
import "./index.css";

export interface PlayerHandle {
    getProgress: () => { playing: boolean, progress: number };
    setProgress: (playing: boolean, progress: number, speed: number) => void;
}

interface PlayerProps {
    src: string;
    subtitles?: string;
    onSeek?: (playing: boolean, progress: number, speed: number) => void;
}

export default forwardRef<PlayerHandle, PlayerProps>(({ src, subtitles, onSeek }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const controlsRef = useRef<HTMLDivElement>(null);
    const clickTimeoutRef = useRef<number | null>(null);

    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [speed, setSpeed] = useState(1);
    const [showControls, setShowControls] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [volume, setVolume] = useState(1);

    const hlsRef = useRef<Hls | null>(null);
    const inactivityTimeoutRef = useRef<number | null>(null);

    const userSeeked = useRef(true);

    useImperativeHandle(ref, () => ({
        getProgress: () => {
            if (videoRef.current === null)
                throw Error("videoRef is null");

            return { playing: !videoRef.current.paused, progress: videoRef.current.currentTime }
        },
        setProgress: async (playing: boolean, progressInSeconds: number, speed: number) => {
            userSeeked.current = false;

            if (videoRef.current && hlsRef.current) {
                if (playing)
                    await videoRef.current.play();
                else
                    await videoRef.current.pause();

                // Safely check for valid duration and progress bounds
                if (progressInSeconds >= 0 && progressInSeconds <= videoRef.current.duration) {
                    videoRef.current.currentTime = progressInSeconds;
                    console.log(`Seeking to time: ${progressInSeconds} seconds`);
                } else {
                    console.warn("Progress (seconds) out of bounds:", progressInSeconds);
                }

                videoRef.current.playbackRate = speed;
            } else {
                console.warn('Video or HLS.js not initialized');
            }
        },
    }));

    useEffect(() => {
        if (Hls.isSupported() && videoRef.current) {
            const hls = new Hls({
                "debug": false
            });
            hlsRef.current = hls;
            hls.loadSource(src);
            hls.attachMedia(videoRef.current);
            hls.on(Hls.Events.ERROR, function (event, data) {
                if (data.fatal) {
                    switch (data.type) {
                        case Hls.ErrorTypes.NETWORK_ERROR:
                            hls.startLoad();
                            break;
                        case Hls.ErrorTypes.MEDIA_ERROR:
                            hls.recoverMediaError();
                            break;
                        default:
                            throw { event, data };
                    }
                }
            });

            // const interval = setInterval(() => {
            //     hls.startLoad();
            // }, 1000);

            // if I ever need this again: userSeeked.current = false
            // videoRef.current.addEventListener("pause", handleSeek);
            // videoRef.current.addEventListener("play", handleSeek);
            // videoRef.current.addEventListener("seeked", handleSeek);

            return () => {
                // if I ever need this again: userSeeked.current = false
                // videoRef.current?.removeEventListener("pause", handleSeek);
                // videoRef.current?.removeEventListener("play", handleSeek);
                // videoRef.current?.removeEventListener("seeked", handleSeek);
                // clearInterval(interval);
                hls.destroy();
                hlsRef.current = null;
            };
        } else if (videoRef.current?.canPlayType("application/vnd.apple.mpegurl")) {
            videoRef.current.src = src;
        }
    }, [src, onSeek]);

    // Update duration and current time - UI Updates
    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        const onLoadedMetadata = () => {
            setDuration(video.duration);
        };

        const onDurationChange = () => {
            setDuration(video.duration);
        };

        const onTimeUpdate = () => {
            setCurrentTime(video.currentTime);
        };

        const onPlay = () => {
            setIsPlaying(true);
        };

        const onPause = () => {
            setIsPlaying(false);
        };

        const onSpeedUpdate = () => {
            console.log("Speed will update");
            setSpeed(video.playbackRate);
        };

        video.addEventListener("loadedmetadata", onLoadedMetadata);
        video.addEventListener("durationchange", onDurationChange);
        video.addEventListener("timeupdate", onTimeUpdate);
        video.addEventListener("play", onPlay);
        video.addEventListener("pause", onPause);
        video.addEventListener("ratechange", onSpeedUpdate);

        return () => {
            video.removeEventListener("loadedmetadata", onLoadedMetadata);
            video.removeEventListener("durationchange", onDurationChange);
            video.removeEventListener("timeupdate", onTimeUpdate);
            video.removeEventListener("play", onPlay);
            video.removeEventListener("pause", onPause);
            video.removeEventListener("ratechange", onSpeedUpdate);
        };
    }, []);

    // Set playback speed on change
    useEffect(() => {
        if (videoRef.current === null) throw new Error("videoRef not set");

        videoRef.current.playbackRate = speed;
    }, [speed]);

    // User triggered
    const handleSpeedChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        if (videoRef.current === null) throw new Error("videoRef not set");

        const newSpeed = parseFloat(e.target.value);
        videoRef.current.playbackRate = newSpeed;
        setSpeed(newSpeed);

        userSeeked.current = true;
        userInteraction();
    };

    // Set volume on change
    useEffect(() => {
        if (videoRef.current === null) throw new Error("videoRef not set");

        videoRef.current.volume = volume;
    }, [volume]);

    // User triggered
    const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const newVolume = parseFloat(e.target.value);
        setVolume(newVolume);

        userSeeked.current = true;
    };

    // Seek video position change
    // User triggered
    const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!videoRef.current) return;

        const newTime = parseFloat(e.target.value);
        videoRef.current.currentTime = newTime;
        setCurrentTime(newTime);

        userSeeked.current = true;
        userInteraction();
    };

    function userInteraction() {
        if (videoRef.current === null) throw new Error("videoRef not set");

        if (userSeeked.current) {
            console.log("User seeked");
            console.trace();
            if (onSeek) onSeek(!videoRef.current.paused, videoRef.current.currentTime, videoRef.current.playbackRate);
        }
    }

    useEffect(() => {
        if (!videoRef.current) return;

        const textTracks = videoRef.current.textTracks;
        for (const track of textTracks) {
            if (track.kind === "subtitles") {
                for (const cue of track.cues || []) {
                    if (cue instanceof VTTCue) {
                        // Move subtitles up when controls are visible
                        cue.line = showControls ? -3 : -1;
                    }
                }
            }
        }
    }, [showControls]);

    // Mouse move to show controls, with inactivity timer to hide
    const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
        // When hovering controls
        const controlsEl = controlsRef.current;
        if (controlsEl && controlsEl.contains(e.target as Node)) {
            setShowControls(true);
            if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
            return;
        }

        // Hide when mouse doesn't move
        setShowControls(true);
        if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);

        inactivityTimeoutRef.current = window.setTimeout(() => {
            setShowControls(false);
        }, 1000);
    };

    const handleMouseEnter = () => {
        setShowControls(true);
        if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
    };

    const handleMouseLeave = () => {
        inactivityTimeoutRef.current = window.setTimeout(() => {
            setShowControls(false);
        }, 1000);
    };

    // Fullscreen change listener to sync state
    useEffect(() => {
        const onFullscreenChange = () => {
            const fullscreenElement =
                document.fullscreenElement ||
                (document as any).webkitFullscreenElement ||
                (document as any).mozFullScreenElement ||
                (document as any).msFullscreenElement;

            setIsFullscreen(fullscreenElement === containerRef.current);
            setShowControls(true); // show controls on fullscreen change
        };

        document.addEventListener("fullscreenchange", onFullscreenChange);
        document.addEventListener("webkitfullscreenchange", onFullscreenChange);
        document.addEventListener("mozfullscreenchange", onFullscreenChange);
        document.addEventListener("MSFullscreenChange", onFullscreenChange);

        return () => {
            document.removeEventListener("fullscreenchange", onFullscreenChange);
            document.removeEventListener("webkitfullscreenchange", onFullscreenChange);
            document.removeEventListener("mozfullscreenchange", onFullscreenChange);
            document.removeEventListener("MSFullscreenChange", onFullscreenChange);
        };
    }, []);

    const handleClick = () => {
        // Delay single click action slightly to detect if double click occurs
        if (clickTimeoutRef.current) {
            window.clearTimeout(clickTimeoutRef.current);
            clickTimeoutRef.current = null;
        }
        clickTimeoutRef.current = window.setTimeout(() => {
            togglePlay(); // single click action - toggle play/pause
            clickTimeoutRef.current = null;
        }, 250); // 250 ms delay, adjust as needed
    };

    const handleDoubleClick = () => {
        if (clickTimeoutRef.current) {
            window.clearTimeout(clickTimeoutRef.current);
            clickTimeoutRef.current = null;
        }
        toggleFullscreen(); // double-click action - toggle fullscreen
    };

    // Play/pause toggle
    // User triggered
    const togglePlay = () => {
        if (!videoRef.current) return;

        if (videoRef.current.paused) videoRef.current.play();
        else videoRef.current.pause();

        userSeeked.current = true;
        userInteraction();
    };

    // Toggle fullscreen on container
    // User triggered
    const toggleFullscreen = () => {
        if (!containerRef.current) return;

        if (!isFullscreen) {
            if (containerRef.current.requestFullscreen) {
                containerRef.current.requestFullscreen();
            } else if ((containerRef.current as any).webkitRequestFullscreen) {
                (containerRef.current as any).webkitRequestFullscreen();
            } else if ((containerRef.current as any).mozRequestFullScreen) {
                (containerRef.current as any).mozRequestFullScreen();
            } else if ((containerRef.current as any).msRequestFullscreen) {
                (containerRef.current as any).msRequestFullscreen();
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            } else if ((document as any).webkitExitFullscreen) {
                (document as any).webkitExitFullscreen();
            } else if ((document as any).mozCancelFullScreen) {
                (document as any).mozCancelFullScreen();
            } else if ((document as any).msExitFullscreen) {
                (document as any).msExitFullscreen();
            }
        }

        userSeeked.current = true;
    };

    // Format time in mm:ss
    const formatTime = (time: number) => {
        if (isNaN(time) || !isFinite(time)) return "--:--";
        const mins = Math.floor(time / 60);
        const secs = Math.floor(time % 60);
        return `${mins}:${secs < 10 ? "0" + secs : secs}`;
    };

    // Keyboard shortcuts
    useEffect(() => {
        function handleKeyDown(e: KeyboardEvent) {
            // Ignore shortcuts when typing in input or textarea
            const activeTag = document.activeElement?.tagName;
            if (activeTag === "INPUT" || activeTag === "TEXTAREA") return;

            if (!videoRef.current) return;

            userSeeked.current = true;

            switch (e.key.toLowerCase()) {
                case " ":
                    e.preventDefault();
                    togglePlay();
                    userInteraction();
                    break;

                case "f":
                    e.preventDefault();
                    toggleFullscreen();
                    break;

                case "f11":
                    e.preventDefault();
                    toggleFullscreen();
                    break;

                // seek with J and L keys
                case "j":
                    e.preventDefault();
                    videoRef.current.currentTime = Math.max(videoRef.current.currentTime - 10, 0);
                    userInteraction();
                    break;

                case "l":
                    e.preventDefault();
                    videoRef.current.currentTime = Math.min(videoRef.current.currentTime + 10, videoRef.current.duration);
                    userInteraction();
                    break;

                // speed decrease U, speed increase O
                case "u":
                    e.preventDefault();
                    setSpeed(prev => Math.max(prev - 0.25, 0.25));
                    break;

                case "o":
                    e.preventDefault();
                    setSpeed(prev => Math.min(prev + 0.25, 3));
                    break;

                // mute/unmute M
                case "m":
                    e.preventDefault();
                    if (videoRef.current) videoRef.current.muted = !videoRef.current.muted;
                    break;

                // Left/Right arrows for seek 5 seconds
                case "arrowleft":
                    e.preventDefault();
                    videoRef.current.currentTime = Math.max(videoRef.current.currentTime - 5, 0);
                    userInteraction();
                    break;

                case "arrowright":
                    e.preventDefault();
                    videoRef.current.currentTime = Math.min(videoRef.current.currentTime + 5, videoRef.current.duration);
                    userInteraction();
                    break;

                // Up/Down arrows for volume 10%
                case "arrowup":
                    e.preventDefault();
                    videoRef.current.volume = Math.min(videoRef.current.volume + 0.1, 1);
                    break;

                case "arrowdown":
                    e.preventDefault();
                    videoRef.current.volume = Math.max(videoRef.current.volume - 0.1, 0);
                    break;
            }
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isFullscreen, setSpeed, containerRef, videoRef, userInteraction]);

    // Check if stream is live (duration is infinite or very large)
    const isLiveStream = !isFinite(duration) || duration === 0;

    return (
        <div
            ref={containerRef}
            className={`relative w-full bg-black select-none flex justify-center items-center ${isFullscreen ? "fixed inset-0" : "rounded-lg"} ${isFullscreen && !showControls ? "cursor-none" : ""}`}
            onMouseMove={handleMouseMove}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            style={{ touchAction: "manipulation" }}
        >
            <video
                ref={videoRef}
                className={`w-full h-full max-w-full max-h-full object-contain ${isFullscreen ? "" : "rounded-lg"}`}
                playsInline
                crossOrigin="anonymous"
            >
                {subtitles && (
                    <track
                        src={subtitles}
                        kind="subtitles"
                        srcLang="en"
                        label="English"
                        default
                    />
                )}
            </video>
            {showControls && (
                <div
                    ref={controlsRef}
                    className={`absolute bottom-2 left-2 right-2 bg-black bg-opacity-60 rounded-lg p-3 flex items-center gap-4 px-4 py-2pace-x-4 text-white select-none`}
                    onClick={(e) => e.stopPropagation()} // prevent click from propagating (helps to keep controls visible)
                >
                    {/* Play/Pause */}
                    <button
                        onClick={togglePlay}
                        className="text-lg focus:outline-none"
                        aria-label={isPlaying ? "Pause" : "Play"}
                    >
                        {isPlaying ? <FaPause /> : <FaPlay />}
                    </button>

                    {/* Current time / Duration or Live */}
                    <div className="text-xs min-w-[40px] tabular-nums">
                        {formatTime(currentTime)}{" "}
                        {isLiveStream ? "(Live)" : `/ ${formatTime(duration)}`}
                    </div>

                    {/* Seek slider */}
                    <input
                        type="range"
                        min={0}
                        max={isLiveStream ? currentTime || 1 : duration}
                        step={0.1}
                        value={currentTime}
                        onChange={handleSeekChange}
                        className={`flex-grow cursor-pointer h-1 rounded-lg appearance-none bg-gray-500 ${isLiveStream ? "opacity-50 cursor-not-allowed" : ""}`}
                        disabled={isLiveStream}
                    />

                    {/* Volume slider */}
                    <div className="flex items-center gap-2">
                        <FaVolumeUp className="text-lg" />
                        <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={volume}
                            onChange={handleVolumeChange}
                            className="w-24 cursor-pointer accent-white"
                        />
                    </div>

                    {/* Speed selector */}
                    <select
                        value={speed}
                        onChange={handleSpeedChange}
                        className="bg-black bg-opacity-70 rounded border border-gray-400 text-white px-2 py-1 text-sm"
                        aria-label="Playback speed"
                    >
                        {[0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3].map((rate) => (
                            <option key={rate} value={rate}>
                                {rate}x
                            </option>
                        ))}
                    </select>

                    {/* Fullscreen toggle */}
                    <button
                        onClick={toggleFullscreen}
                        className="text-lg focus:outline-none"
                        aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                    >
                        {isFullscreen ? <FaCompress /> : <FaExpand />}
                    </button>
                </div>
            )}
        </div>
    );
});
