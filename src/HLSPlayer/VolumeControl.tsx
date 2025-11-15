import { ChangeEventHandler, MouseEventHandler, useState } from "react";
import { FaVolumeUp, FaVolumeMute } from "react-icons/fa";
import { FaVolumeHigh, FaVolumeLow } from "react-icons/fa6";

interface VolumeControlProps {
    volume: number;
    muted: boolean;
    onVolumeChange?: ChangeEventHandler<HTMLInputElement>;
    onToggleMute?: MouseEventHandler;
}

export default function VolumeControl({ volume, muted, onVolumeChange, onToggleMute }: VolumeControlProps) {
    const [isHovering, setIsHovering] = useState(false);
    const [isDragging, setIsDragging] = useState(false);

    const handleMouseEnter = () => setIsHovering(true);
    const handleMouseLeave = () => setIsHovering(false);

    // Create synthetic input event
    const triggerChange = (newVolume: number) => {
        if (!onVolumeChange) return;

        const syntheticEvent = {
            target: { value: newVolume.toString() },
        } as unknown as React.ChangeEvent<HTMLInputElement>;

        onVolumeChange(syntheticEvent);
    };

    const calculateVolumeFromMouse = (e: MouseEvent, track: HTMLDivElement) => {
        const rect = track.getBoundingClientRect();
        const offset = rect.bottom - e.clientY;
        let newVolume = offset / rect.height;
        newVolume = Math.max(0, Math.min(1, newVolume));
        return newVolume;
    };

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
        e.preventDefault();
        const track = e.currentTarget;
        setIsDragging(true);

        const onMouseMove = (moveEvent: MouseEvent) => {
            const newVolume = calculateVolumeFromMouse(moveEvent, track);
            triggerChange(newVolume);
        };

        const onMouseUp = () => {
            window.removeEventListener("mousemove", onMouseMove);
            window.removeEventListener("mouseup", onMouseUp);
            setIsDragging(false);
        };

        window.addEventListener("mousemove", onMouseMove);
        window.addEventListener("mouseup", onMouseUp);

        // Trigger initial volume change
        const newVolume = calculateVolumeFromMouse(e.nativeEvent, track);
        triggerChange(newVolume);
    };

    const handleMuteClick = (e: React.MouseEvent) => {
        if (onToggleMute) onToggleMute(e);
    };

    return (
        <div className="relative flex flex-col items-center select-none" style={{ width: "1em", height: "1em" }}>
            {/* Hover area */}
            <div
                className="absolute bottom-0 flex flex-col items-center pointer-events-auto bg-black rounded-lg"
                style={{
                    pointerEvents: "auto",
                    height: (isHovering || isDragging) ? "8rem" : "1em", // expand upward
                    width: "2em"
                }}
                onMouseEnter={handleMouseEnter}
                onMouseLeave={handleMouseLeave}
            >
                {/* Custom slider */}
                {(isHovering || isDragging) && onVolumeChange && (
                    <div
                        className="relative w-4 h-20 mx-auto mt-4 cursor-pointer"
                        onMouseDown={handleMouseDown}
                    >
                        {/* Track */}
                        <div className="absolute w-1 h-full rounded-lg bg-gray-500 ml-1.5" />

                        {/* Filled portion */}
                        <div
                            className="absolute bottom-0 w-1 bg-white rounded ml-1.5"
                            style={{ height: `${volume * 100}%` }}
                        />
                        {/* Thumb */}
                        <div
                            className="absolute w-4 h-4 bg-white rounded-full left-1/2 -translate-x-1/2 translate-y-1/2"
                            style={{ bottom: `${volume * 100}%` }}
                        />
                    </div>
                )}

                {/* Volume button stays fixed at bottom */}
                <div className="absolute -bottom-0.5">
                    {volume === 0 || muted ? (
                        <FaVolumeMute onClick={handleMuteClick} className="cursor-pointer text-lg" />
                    ) : volume < 0.5 ? (
                        <FaVolumeLow onClick={handleMuteClick} className="cursor-pointer text-lg" /> // low volume
                    ) : (
                        <FaVolumeHigh onClick={handleMuteClick} className="cursor-pointer text-lg" /> // high volume
                    )}
                </div>
            </div>
        </div>
    );
}