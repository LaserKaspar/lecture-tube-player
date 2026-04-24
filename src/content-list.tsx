chrome.storage.local.get(null, (items) => {
    console.log("Full extension storage:", items);

    // Get current page params to identify if we are already on a video page
    const currentUrl = new URL(window.location.href);
    const currentPageId = currentUrl.searchParams.get('id');
    const currentEpisodeId = currentUrl.searchParams.get('e');

    // Get all <a href> elements
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("a[href]"));

    // Filter links that match the TUWEL OpenCast pattern
    const openCastLinks = links.filter((link) =>
        link.href.startsWith("https://tuwel.tuwien.ac.at/mod/opencast/")
    );

    openCastLinks.forEach((link) => {
        const url = new URL(link.href);
        const pageId = url.searchParams.get('id');
        const episodeId = url.searchParams.get('e');

        // Check if current page matches these if so skip
        if (pageId === currentPageId && episodeId === currentEpisodeId) {
            return;
        }

        // Compose your keys for playback and duration
        const playbackKey = `hlsplayer-playback-${pageId}-${episodeId}`;
        const durationKey = `hlsplayer-duration-${pageId}-${episodeId}`;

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