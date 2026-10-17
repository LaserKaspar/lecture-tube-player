import { $, file } from "bun";
import fs from "fs";
import path from "path";
import { createWriteStream } from "fs";
import archiver from "archiver";

const SRC = "src";
const DIST = "dist";
const ZIP_PATH = `${DIST}/lecture-tube-player.zip`;
const XPI_PATH = `${DIST}/lecture-tube-player-mobile.xpi`;
const MANIFEST = `${SRC}/manifest.json`;
const PLAYER_FRAME = `${SRC}/player-frame.html`;
const EPISODE_INJECTOR = `${SRC}/episode-injector.js`;
const ICONS = [`${SRC}/icon16.png`, `${SRC}/icon48.png`, `${SRC}/icon128.png`];
const CSS_ENTRY = `${SRC}/index.css`;
const CSS_DIST = `${DIST}/index.css`;

async function build() {
    console.log("🚧 Building extension...");

    // ensure dist exists
    if (!fs.existsSync(DIST)) fs.mkdirSync(DIST);

    // 1️⃣ process Tailwind CSS with PostCSS
    if (fs.existsSync(CSS_ENTRY)) {
        console.log("🖌️  Processing Tailwind CSS...");
        await $`npx postcss ${CSS_ENTRY} -o ${CSS_DIST}`;
    }

    // 2️⃣ bundle React content script
    console.log("⚛️  Bundling React content script...");
    await $`bun build ${SRC}/content-list.tsx --outdir ${DIST} --minify --sourcemap --target browser --env inline`;
    await $`bun build ${SRC}/content-player.tsx --outdir ${DIST} --minify --sourcemap --target browser --env inline`;

    await $`bun build ${SRC}/player-frame.tsx --outdir ${DIST} --minify --sourcemap --target browser --env inline`;

    // 3️⃣ copy manifest
    console.log("📄 Copying manifest...");
    await Bun.write(`${DIST}/manifest.json`, Bun.file(MANIFEST));
    await Bun.write(`${DIST}/player-frame.html`, Bun.file(PLAYER_FRAME));
    await Bun.write(`${DIST}/episode-injector.js`, Bun.file(EPISODE_INJECTOR));

    // 4️⃣ copy icons (if present)
    for (const icon of ICONS) {
        if (fs.existsSync(icon)) {
            const dest = path.join(DIST, path.basename(icon));
            await Bun.write(dest, Bun.file(icon));
        }
    }

    console.log("📦 Creating ZIP...");

    // create a new zip stream
    const zipStream = createWriteStream(ZIP_PATH);
    const archive = archiver("zip", { zlib: { level: 9 } });

    const zipPromise = new Promise((resolve, reject) => {
        archive.pipe(zipStream);

        // include only files that are NOT .zip
        fs.readdirSync(DIST).forEach(file => {
            if (!file.endsWith(".zip")) {
                archive.file(path.join(DIST, file), { name: file });
            }
        });

        zipStream.on("error", (err) => {
            if (err.code === "EBUSY" || err.code === "EPERM") {
                console.error(`❌ Cannot write to ${ZIP_PATH} — the file may be locked by another program (e.g. Firefox).`);
            } else {
                console.error(`❌ Write stream error for ${ZIP_PATH}:`, err);
            }
            reject(err);
        });

        archive.on("error", (err) => {
            console.error(`❌ Archiver error:`, err);
            reject(err);
        });

        zipStream.on("close", resolve);

        archive.finalize();
    });

    await zipPromise;

    console.log("📦 Creating XPI...");
    await Bun.write(XPI_PATH, file(ZIP_PATH));

    console.log(`✅ Done! Ready: ${ZIP_PATH}`);
}

await build();
