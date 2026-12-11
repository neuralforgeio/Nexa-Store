import ZAI from "z-ai-web-dev-sdk";
import fs from "fs";

type Spec = { slug: string; prompt: string };

const SPECS: Spec[] = [
  { slug: "free-fire", prompt: "Battle royale mobile game key art, survivor with rifle in orange fire storm, dramatic action, vibrant digital illustration, no text" },
  { slug: "ff-max", prompt: "Battle royale game art, futuristic soldier squad jumping from plane, golden and red theme, high quality digital painting, no text" },
  { slug: "valorant", prompt: "Tactical shooter game art, futuristic agent with pistol, red and dark grey angular geometric theme, cinematic digital illustration, no text" },
  { slug: "genshin-impact", prompt: "Anime fantasy open world art, floating islands with golden crystals and blue skies, vibrant gacha game illustration, no text" },
  { slug: "honor-of-kings", prompt: "Chinese mythology MOBA game art, armored warrior with glowing blade, gold and jade theme, digital painting, no text" },
  { slug: "honkai-star-rail", prompt: "Anime space fantasy art, purple haired girl on cosmic train through starry galaxy, vibrant illustration, no text" },
  { slug: "pubg", prompt: "Battle royale game art, soldier with level 3 helmet and pan on green battlefield, realistic digital art, no text" },
  { slug: "mobile-legends", prompt: "Fantasy MOBA game art, hero with glowing sword and magic effects, blue and gold theme, mobile game illustration, no text" },
  { slug: "roblox", prompt: "Colorful blocky 3D game world art, cube characters adventure, bright playful illustration, no text" },
  { slug: "call-of-duty", prompt: "Military shooter game art, soldier silhouette at sunset battlefield, realistic cinematic digital art, no text" },
  { slug: "zenless-zone-zero", prompt: "Urban fantasy anime game art, stylish character with neon city background, purple and yellow theme, no text" },
  { slug: "point-blank", prompt: "Tactical FPS game art, counter terrorist soldier aiming rifle, blue and orange theme, digital illustration, no text" },
  { slug: "delta-force", prompt: "Military operation game art, special forces helicopter over desert canyon, realistic digital painting, no text" },
  { slug: "brawl-stars", prompt: "Colorful cartoon arena battle game art, cute characters with star powers, vibrant playful illustration, no text" },
  { slug: "arena-breakout", prompt: "Tactical extraction shooter game art, soldier with night vision in dark warehouse, green and black theme, no text" },
  { slug: "stumble-guys", prompt: "Colorful party battle royale game art, cute jelly characters racing through obstacle course, playful 3D illustration, no text" },
  { slug: "modern-warships", prompt: "Naval warfare game art, futuristic warship on ocean with missiles, realistic digital painting, no text" },
  { slug: "blood-strike", prompt: "Arena shooter game art, soldier with katana and rifle in red smoke, action digital illustration, no text" },
  { slug: "sausage-man", prompt: "Funny battle royale game art, cute sausage characters with weapons, colorful playful illustration, no text" },
  { slug: "fc-mobile", prompt: "Football soccer game art, player kicking glowing ball in stadium, green and gold theme, digital illustration, no text" },
  { slug: "magic-chess", prompt: "Fantasy chess strategy game art, magical chess pieces with glowing runes on board, purple and gold theme, no text" },
  { slug: "new-game", prompt: "Mystery new game promotional art, glowing question mark with neon particles, dark blue theme, no text" },
  { slug: "extra-game", prompt: "Fantasy adventure game art, hero with magic staff facing dragon, epic digital painting, no text" },
];

async function main() {
  fs.mkdirSync("public/thumbs", { recursive: true });
  let zai: any;
  try {
    zai = await ZAI.create();
  } catch (e) {
    console.error("SDK init failed:", (e as Error).message);
    process.exit(1);
  }
  for (const { slug, prompt } of SPECS) {
    const out = `public/thumbs/${slug}.webp`;
    if (fs.existsSync(out)) {
      console.log("skip", slug);
      continue;
    }
    try {
      const res = await zai.images.generations.create({
        prompt: `${prompt}, landscape composition, rich colors, high quality, detailed`,
        size: "1344x768",
      });
      fs.writeFileSync(out, Buffer.from(res.data[0].base64, "base64"));
      console.log("ok", slug);
    } catch (e) {
      console.error("fail", slug, (e as Error).message);
    }
  }
}

main();
