import React, { useState, useEffect, ChangeEvent, useRef } from "react";

interface Option {
    value: any;
    label: string;
}

interface ResizingSelectProps {
    value?: any;
    onChange: (e: ChangeEvent<HTMLSelectElement>) => void;
    options: Option[];
}

export default function ResizingSelect({
    value: initialValue,
    onChange,
    options
}: ResizingSelectProps) {
    const selectRef = useRef<HTMLSelectElement>(null);

    const [value, setValue] = useState(initialValue);

    useEffect(() => {
        resizeSelect()
    }, [selectRef]);

    function handleChange(e: ChangeEvent<HTMLSelectElement>) {
        setValue(e.target.value);
        onChange(e);
    }

    function resizeSelect() {
        if (!selectRef.current) return;

        const selectedOption = selectRef.current.selectedOptions[0];
        if (!selectedOption) return;

        // Hidden measurement span
        const measurer = document.createElement("span");
        const selectStyles = getComputedStyle(selectRef.current);

        // Copy all text-relevant styles
        const properties = [
            "font-size",
            "font-family",
            "font-weight",
            "font-stretch",
            "font-style",
            "font-variant",
            "letter-spacing",
            "text-transform",
            "text-indent",
            "line-height",
            "padding",
        ];

        properties.forEach(prop => {
            measurer.style.setProperty(prop, selectStyles.getPropertyValue(prop));
        });

        measurer.style.position = "absolute";
        measurer.style.visibility = "hidden";
        measurer.style.whiteSpace = "pre";

        measurer.textContent = selectedOption.textContent ?? "";

        document.body.appendChild(measurer);

        const textWidth = measurer.getBoundingClientRect().width;
        document.body.removeChild(measurer);

        // Calculate full width including select arrow
        const paddingLeft = parseFloat(selectStyles.paddingLeft);
        const paddingRight = parseFloat(selectStyles.paddingRight);

        selectRef.current.style.width = `${textWidth + paddingLeft + paddingRight}px`;
    };

    return (
        <select
            ref={selectRef}
            value={value}
            onChange={(e) => { handleChange(e); resizeSelect() }}
            className="bg-black bg-opacity-70 cursor-pointer rounded text-white px-2 py-1 text-sm"
        >
            {options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                    {opt.label}
                </option>
            ))}
        </select>
    );
}