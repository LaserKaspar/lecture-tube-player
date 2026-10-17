(function() {
    function sendEpisode() {
        if (window.episode) {
            window.postMessage({ type: "SET_TUWEL_EPISODE_DATA_FROM_MAIN_PAGE", episode: window.episode }, "*");
        }
    }
    sendEpisode();
    window.addEventListener("load", sendEpisode);
})();