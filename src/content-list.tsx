chrome.storage.local.get(null, (items) => {
    console.log("Full extension storage:", items);

    // Get all <a href> elements
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"));

    // Filter links that match the TUWEL OpenCast pattern
    const openCastLinks = links.filter((link) =>
        link.href.startsWith("https://tuwel.tuwien.ac.at/mod/opencast/")
    );

    openCastLinks.forEach((link) => {
        const url = link.href;

        // Compose your keys for playback and duration
        const playbackKey = `hlsplayer-playback-${url}`;
        const durationKey = `hlsplayer-duration-${url}`;

        const playback = items[playbackKey];
        const duration = items[durationKey];

        if (typeof playback === "number" && typeof duration === "number" && duration > 0) {
            const percent = Math.floor((playback / duration) * 100);

            // Append percentage to the link text if not already present
            if (!link.textContent?.includes("%")) {
                link.textContent += ` (${percent}%)`;
            }
        }
    });
});