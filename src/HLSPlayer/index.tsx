"use client";
import React, {
    useRef,
    useEffect,
    useState,
    forwardRef,
    useImperativeHandle,
} from "react";
import { FaPlay, FaPause, FaExpand, FaCompress, FaVolumeUp } from "react-icons/fa";
import Hls from "hls.js";
import TimelineSlider from "./TimelineSlider";
import VolumeControl from "./VolumeControl";
import ResizingSelect from "./ResizingSelect";
import { VTTCue, WebVTT } from "vtt.js"; //TODO: Add types

export interface PlayerHandle {
    videoRef: HTMLVideoElement | null,
    containerRef: HTMLDivElement | null,
    getProgress: () => { playing: boolean, progress: number };
    setProgress: (playing: boolean, progress: number, speed: number) => void;
}

interface Subtitle {
    id: string;
    url: string;
    name: string;
}

interface PlayerProps {
    src: string | { url: string, desc: string }[];
    subtitles?: Subtitle[];
    onSeek?: (playing: boolean, progress: number, speed: number) => void;
    videoid?: string; // id which is used to store video specific settings
    storageType?: typeof useExtensionStorageState,
}

/**
 * Don't store settings & progress at all
 * @param key 
 * @param defaultValue 
 * @param overwriteDuringLoading if a write comes in when it was not loaded yet discard load
 * @returns 
 */
export function useNoStorageState<T>(_key: string, defaultValue: T, _overwriteDuringLoading = false) {
    const [state, setState] = useState<T>(defaultValue);
    return [state, setState, true] as const;
}

/**
 * Store settings & progress in local storage
 * @param key 
 * @param defaultValue 
 * @param overwriteDuringLoading if a write comes in when it was not loaded yet discard load
 * @returns 
 */
export function useLocalStorageState<T>(key: string, defaultValue: T, _overwriteDuringLoading = false) {
    const [state, setState] = useState<T>(() => {
        try {
            const stored = localStorage.getItem(key);
            return stored ? JSON.parse(stored) as T : defaultValue;
        } catch {
            return defaultValue;
        }
    });

    useEffect(() => {
        try {
            localStorage.setItem(key, JSON.stringify(state));
        } catch {
            // ignore write errors
        }
    }, [key, state]);

    return [state, setState, true] as const;
}

/**
 * Store settings & progress in extension storage
 * @param key 
 * @param defaultValue 
 * @param overwriteDuringLoading if a write comes in when it was not loaded yet discard load
 * @returns 
 */
export function useExtensionStorageState<T>(key: string, defaultValue: T, overwriteDuringLoading = false) {
    const [state, setStateInternal] = useState<T>(defaultValue);
    const [loaded, setLoaded] = useState(false);
    const loadedRef = useRef(false);

    useEffect(() => {
        loadedRef.current = loaded;
    }, [loaded]);

    useEffect(() => {
        if (typeof chrome === "undefined" || !chrome.storage?.local) {
            loadedRef.current = true;
            setLoaded(true);
            return;
        }

        chrome.storage.local.get([key], (result: Record<string, T>) => {
            const storedValue = result[key];

            if (storedValue !== undefined) {
                if (!overwriteDuringLoading) {
                    setStateInternal(storedValue);
                }
            }

            loadedRef.current = true;
            setLoaded(true);
        });
    }, [key, overwriteDuringLoading]);

    useEffect(() => {
        if (!loadedRef.current) return;
        if (typeof chrome !== "undefined" && chrome.storage?.local) {
            chrome.storage.local.set({ [key]: state });
            console.log("set", key, state);
        }
    }, [key, state]);

    const setState = (value: T | ((prev: T) => T)) => {
        if (overwriteDuringLoading || loadedRef.current) {
            setStateInternal(value);
        }
    };

    return [state, setState, loaded] as const;
}

export default forwardRef<PlayerHandle, PlayerProps>(({ src, subtitles, onSeek, videoid, storageType = useNoStorageState }, ref) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const controlsRef = useRef<HTMLDivElement[]>([]);
    const clickTimeoutRef = useRef<number | null>(null);
    const lastPointerTypeRef = useRef<string>("mouse");
    const hlsRef = useRef<Hls | null>(null);
    const inactivityTimeoutRef = useRef<number | null>(null);
    const userSeeked = useRef(true);

    const [isPlaying, setIsPlaying] = useState(false);
    const [showControls, setShowControls] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [trackAnchorTop, setTrackAnchorTop] = useState(false);

    const [activeSource, setActiveSource] = useState(Array.isArray(src) ? src[0].url : src); // TODO: Might want to persist this (id of selected stream) as well 

    const [cues, setCues] = useState<VTTCue[]>([]);
    const [currentSubtitle, setCurrentSubtitle] = useState<string>("");

    const useActiveStorageState = storageType;

    const [activeSubtitleId, setActiveSubtitleId] = useActiveStorageState<string | undefined>("hlsplayer-subtitle", undefined);
    const [currentTime, setCurrentTime, currentTimeLoaded] = useActiveStorageState("hlsplayer-playback-" + (videoid ? videoid : (Array.isArray(src) ? src[0].url : src)), 0);
    const [duration, setDuration] = useActiveStorageState("hlsplayer-duration-" + (videoid ? videoid : (Array.isArray(src) ? src[0].url : src)), 0, true);
    const [speed, setSpeed] = useActiveStorageState("hlsplayer-speed", 1);
    const [volume, setVolume] = useActiveStorageState("hlsplayer-volume", 1);
    const [isMuted, setIsMuted] = useActiveStorageState("hlsplayer-muted", false);

    useEffect(() => {
        if (!videoRef.current || !subtitles) return;

        if (!activeSubtitleId) {
            setCues([]);
            setCurrentSubtitle("");
            return;
        }

        let trackController: VTTCue[] = [];

        const loadSubtitle = async (sub: Subtitle) => {
            const res = await fetch(sub.url);
            const text = await res.text();
            const parser = new WebVTT.Parser(window, WebVTT.StringDecoder());
            const cues: VTTCue[] = [];
            parser.oncue = (cue: VTTCue) => {
                cues.push(cue);
            };
            parser.parse(text);
            parser.flush();
            return cues;
        };

        const loadActiveSubtitle = async () => {
            const activeSub = subtitles.find((s) => s.id === activeSubtitleId);
            if (!activeSub) return;
            trackController = await loadSubtitle(activeSub);
            setCues(trackController);
        };

        loadActiveSubtitle();
    }, [subtitles, activeSubtitleId]);

    useEffect(() => {
        if (!videoRef.current || cues.length === 0) {
            setCurrentSubtitle("");
            return;
        }

        const video = videoRef.current;

        const updateSubtitle = () => {
            const time = video.currentTime;
            const activeCue = cues.find((cue) => time >= cue.startTime && time <= cue.endTime);
            setCurrentSubtitle(activeCue?.text || "");
        };

        video.addEventListener("timeupdate", updateSubtitle);
        return () => video.removeEventListener("timeupdate", updateSubtitle);
    }, [cues]);

    useImperativeHandle(ref, () => ({
        videoRef: videoRef.current,
        containerRef: containerRef.current,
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
        if (!videoRef.current) return;

        // When the source changes try to keep the old time 
        const previousTime = currentTime || videoRef.current.currentTime;
        videoRef.current.currentTime = currentTime;
        const wasPlaying = !videoRef.current.paused;

        videoRef.current.addEventListener("canplay", () => {
            console.log("canplay", currentTime, wasPlaying);
            if (!videoRef.current) return;

            videoRef.current.currentTime = previousTime;
            if (wasPlaying) {
                videoRef.current.play();
            }

        }, { once: true });

        if (Hls.isSupported()) {
            if (!hlsRef.current) return;

            hlsRef.current.loadSource(activeSource);
        } else if (videoRef.current.canPlayType("application/vnd.apple.mpegurl")) {
            videoRef.current.src = activeSource;
            videoRef.current.currentTime = currentTime;
        }

        //TODO: Subtitles break when activeSource is switched
    }, [activeSource, currentTimeLoaded]);

    useEffect(() => {
        if (!videoRef.current) return;

        if (Hls.isSupported()) {
            const hls = new Hls({
                "debug": false
            });
            hlsRef.current = hls;
            hls.loadSource(activeSource);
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
        } else if (videoRef.current.canPlayType("application/vnd.apple.mpegurl")) {
            videoRef.current.src = activeSource;
            videoRef.current.currentTime = currentTime;
        }
    }, []);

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

    // User triggered
    const handleToggleMute = () => {
        setIsMuted(!isMuted);
    }

    function userInteraction() {
        if (videoRef.current === null) throw new Error("videoRef not set");

        if (userSeeked.current) {
            console.log("User seeked");
            console.trace();
            if (onSeek) onSeek(!videoRef.current.paused, videoRef.current.currentTime, videoRef.current.playbackRate);
        }
    }

    function isTargetControls(target: Node): boolean {
        return controlsRef.current.some(control => control.contains(target))
    }

    // Mouse move to show controls, with inactivity timer to hide
    const handlePointerMove = (e: React.PointerEvent) => {
        // When hovering controls
        if (e.pointerType === "mouse" && isTargetControls(e.target as Node)) {
            setShowControls(true);
            if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
            return;
        }

        // Automatically hides when mouse doesn't move
        if (e.pointerType === "mouse") {
            timeoutControlsShow();
            timeoutControlsHide();
        }
    };

    const timeoutControlsShow = () => {
        setShowControls(true);
        if (inactivityTimeoutRef.current) clearTimeout(inactivityTimeoutRef.current);
    }
    const timeoutControlsHide = (timeout?: number) => {
        console.trace("hide");
        inactivityTimeoutRef.current = window.setTimeout(() => {
            setShowControls(false);
        }, timeout ?? 1000);
    }

    const handlePointerEnter = (e: React.PointerEvent) => {
        if (e.pointerType === "mouse")
            timeoutControlsShow()
    };

    const handlePointerLeave = (e: React.PointerEvent) => {
        if (e.pointerType === "mouse")
            timeoutControlsHide()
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

    const handlePointerDown = (e: React.PointerEvent) => {
        const pointerType = e.pointerType;
        lastPointerTypeRef.current = pointerType;

        // reset timer of single click
        if (clickTimeoutRef.current !== null) {
            window.clearTimeout(clickTimeoutRef.current);
            clickTimeoutRef.current = null;

            // Doubleclick occurred
            console.log("Double Click/Tap", pointerType);
            if (pointerType === "mouse") {
                toggleFullscreen();
            }
            else if (pointerType === "touch") {
                const rect = e.currentTarget.getBoundingClientRect();
                const clickX = e.clientX - rect.left;
                const elementWidth = rect.width;

                if (clickX < elementWidth / 3) {
                    seekLeft();
                } else if (clickX < (elementWidth * 2) / 3) {
                    togglePlay();
                } else {
                    seekRight();
                }
            }
            return;
        }

        if (e.pointerType === "touch") {
            if (showControls && !isTargetControls(e.target as Node)) {
                timeoutControlsHide(0);
            }
            else {
                timeoutControlsShow();
            }
        }
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        if (e.pointerType === "touch")
            timeoutControlsHide(3000);
    }

    const handleClick = () => {
        // wait for time to abort single click action should a double tap occur
        clickTimeoutRef.current = window.setTimeout(() => {
            if (lastPointerTypeRef.current === "mouse") {
                togglePlay();
            }
            clickTimeoutRef.current = null;
        }, 250);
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
    function toggleFullscreen() {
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
                    handleToggleMute();
                    break;

                // Left/Right arrows for seek 5 seconds
                case "arrowleft":
                    e.preventDefault();
                    seekLeft()
                    userInteraction();
                    break;

                case "arrowright":
                    e.preventDefault();
                    seekRight();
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

    function seekLeft() {
        if (!videoRef.current) return;
        videoRef.current.currentTime = Math.max(videoRef.current.currentTime - 5, 0);
    }

    function seekRight() {
        if (!videoRef.current) return;
        videoRef.current.currentTime = Math.min(videoRef.current.currentTime + 5, videoRef.current.duration);
    }


    const handleSourceChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        setActiveSource(e.target.value);
    };

    function handleSubtitleClick(e: React.MouseEvent<HTMLDivElement>) {
        if (!videoRef.current) return

        e.stopPropagation();
        // Move Subtitles
        setTrackAnchorTop(!trackAnchorTop);
    }

    // Check if stream is live (duration is infinite or very large)
    const isLiveStream = !isFinite(duration) || duration === 0;

    return (
        <div
            ref={containerRef}
            className={`overflow-hidden relative w-full bg-black select-none flex justify-center items-center ${isFullscreen ? "fixed inset-0" : "rounded-lg"} ${isFullscreen && !showControls ? "cursor-none" : ""}`}
            onPointerMove={handlePointerMove}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onClick={handleClick}
            style={{ touchAction: "manipulation" }}
        >
            <video
                ref={videoRef}
                className={`w-full h-full max-w-full max-h-full object-contain ${isFullscreen ? "" : "rounded-lg"}`}
                playsInline
                crossOrigin="anonymous"
                muted={isMuted}
            />

            {/* Render subtitles manually */}
            <div
                className="px-5 bg-black/50 absolute left-1/2 transform -translate-x-1/2 text-center text-white text-lg drop-shadow-lg whitespace-pre-line"
                style={{
                    top: trackAnchorTop ? "5px" : undefined, // mimic line = 0
                    bottom: trackAnchorTop ? undefined : showControls ? "65px" : "5px", // mimic negative line offset
                }}
                onClick={handleSubtitleClick}
            >
                {currentSubtitle}
            </div>

            {showControls && (
                <>
                    {/* Top-left video-feed select */}
                    {
                        Array.isArray(src) ? (
                            <div
                                ref={(el) => {
                                    if (el) controlsRef.current.push(el);
                                }}
                                className="absolute top-2 left-2 bg-black bg-opacity-60 rounded-lg p-2 flex items-center gap-2 text-white select-none"
                                onClick={(e) => e.stopPropagation()} // prevents pauseplay on navbar
                            >
                                <ResizingSelect
                                    value={activeSource}
                                    onChange={handleSourceChange}
                                    options={src.map(s => ({ value: s.url, label: s.desc }))}
                                />
                            </div>
                        ) : undefined
                    }

                    {/* Bottom controls */}
                    <div
                        ref={(el) => {
                            if (el) controlsRef.current.push(el);
                        }}
                        className={`absolute bottom-2 left-2 right-2 bg-black bg-opacity-60 rounded-lg p-3 flex items-center gap-4 px-4 py-2pace-x-4 text-white select-none`}
                        onClick={(e) => e.stopPropagation()} // prevents pauseplay on navbar
                    >
                        {/* Play/Pause */}
                        <button
                            onClick={togglePlay}
                            className="cursor-pointer text-lg focus:outline-none"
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
                        <TimelineSlider
                            value={currentTime}
                            max={isLiveStream ? currentTime || 1 : duration}
                            onChange={handleSeekChange}
                        />

                        {/* Volume slider */}
                        <VolumeControl volume={volume} muted={isMuted} onVolumeChange={handleVolumeChange} onToggleMute={handleToggleMute} />

                        {/* Speed selector */}
                        <ResizingSelect
                            value={speed}
                            onChange={handleSpeedChange}
                            options={[
                                0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3
                            ].map(rate => ({ value: rate, label: `${rate}x` }))}
                        />

                        {/* Subtitle selector */}
                        {subtitles && (
                            <ResizingSelect
                                value={activeSubtitleId ?? ""}
                                onChange={e => { setActiveSubtitleId(e.target.value || undefined) }}
                                options={[
                                    { value: "", label: "Subtitles Off" },
                                    ...subtitles.map(sub => ({ value: sub.id, label: sub.name }))
                                ]}
                            />
                        )}


                        {/* Fullscreen toggle */}
                        <button
                            onClick={toggleFullscreen}
                            className="text-lg cursor-pointer focus:outline-none"
                            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                        >
                            {isFullscreen ? <FaCompress /> : <FaExpand />}
                        </button>
                    </div>
                </>
            )}
        </div>
    );
});
