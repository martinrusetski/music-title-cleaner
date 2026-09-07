import { readCapability, scanMusicLibrary } from "../src/music/appleMusicAdapter.js";

const command = process.argv[2] ?? "capability";

if (command === "capability") {
  const capability = await readCapability();
  process.stdout.write(`${JSON.stringify(capability, null, 2)}\n`);
} else if (command === "scan") {
  const scan = await scanMusicLibrary((progress) => {
    process.stderr.write(`${progress.stage} ${progress.completed}/${progress.total}\n`);
  });
  process.stdout.write(`${JSON.stringify(scan)}\n`);
} else {
  throw new Error("Usage: npm run probe -- [capability|scan]");
}
