import React, { useRef, useState, useEffect } from "react";

interface TimelineSliderProps {
    value: number;
    max: number;
    onChange?: (event: React.ChangeEvent<HTMLInputElement>) => void;
    disabled?: boolean;
}

export default function TimelineSlider({ value, max, onChange, disabled }: TimelineSliderProps) {
    const trackRef = useRef<HTMLDivElement>(null);
    const [dragging, setDragging] = useState(false);

    // Convert mouse X to value
    const updateValue = (clientX: number) => {
        if (!trackRef.current) return;
        const rect = trackRef.current.getBoundingClientRect();
        let percent = (clientX - rect.left) / rect.width;
        percent = Math.max(0, Math.min(1, percent));

        // create a synthetic event for the onChange callback
        const value = percent * max;
        const syntheticEvent = {
            target: { value: value.toString() },
        } as unknown as React.ChangeEvent<HTMLInputElement>;

        if(onChange)
            onChange(syntheticEvent);
    };

    const handlePointerDown = (e: React.PointerEvent) => {
        if (disabled) return;
        setDragging(true);
        updateValue(e.clientX);

        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: PointerEvent) => {
        if (!dragging) return;
        updateValue(e.clientX);
    };

    const handlePointerUp = (e: PointerEvent) => {
        if (dragging) {
            setDragging(false);
            try {
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
            } catch {}
        }
    };

    useEffect(() => {
        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);
        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
        };
    }, [dragging]);

    const percent = Math.max(0, Math.min(100, (value / max) * 100));

    return (
        <div
            ref={trackRef}
            className={`flex-grow relative h-5 cursor-pointer ${disabled ? "opacity-50 pointer-events-none" : ""}`}
            onPointerDown={handlePointerDown}
        >
            {/* Track */}
            <div className="absolute w-full h-1 rounded-lg bg-gray-500 mt-2" />

            {/* Filled portion */}
            <div
                className="absolute h-1 rounded-lg bg-white mt-2"
                style={{ width: `${percent}%` }}
            />

            {/* Thumb */}
            <div
                className="absolute w-4 h-4 bg-white rounded-full mt-0.5"
                style={{ left: `${percent}%`, transform: `translate(-50%, 0)` }}
            />
        </div>
    );
}