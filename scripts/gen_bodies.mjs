// Genera arte de cuerpo completo (idle + ataque) para los 12 héroes
// y 5 enemigos de Age of Defenders usando el CLI z-ai.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const RAW = '/home/z/my-project/aod-bodies-raw';
fs.mkdirSync(RAW, { recursive: true });

const STYLE =
  'full body anime game character illustration, cel shaded, dark fantasy style, clean lineart, high quality, ' +
  'whole body visible from head to feet, feet at the very bottom of the frame, ' +
  'isolated on a plain pure white background, no ground, no shadow under the character, no text, no logo, no border, vertical composition';

const HEROES = [
  { id: 'alise', desc: 'young female gunslinger with long white hair, amber eyes, dark purple military coat with gold trim, dual glowing orange fire energy pistols' },
  { id: 'aria', desc: 'agile female ninja assassin with short crimson red hair, dark charcoal outfit with red scarf, throwing ice shurikens with frost mist' },
  { id: 'erian', desc: 'male martial artist fighter with messy pink hair, red eyes, dark purple fighting gi with wraps, glowing electric power gauntlets on both fists, yellow lightning sparks' },
  { id: 'elian', desc: 'elegant female swordswoman with pink hair in a ponytail, white and gold light armor dress, holding a radiant twin sword with golden light aura' },
  { id: 'nova', desc: 'calm male sniper with slicked blonde hair, blue eyes, dark navy tactical uniform, large futuristic assault rifle charged with purple dark void energy' },
  { id: 'lucia', desc: 'gentle female star summoner with long light-blue hair, green eyes, dark blue starry robe, floating plasma orbs of pink light orbiting her hand' },
  { id: 'dhan', desc: 'stoic male executioner with long silver-grey hair, red eyes, black long coat with red lining, dual Desert Eagle pistols, one burning fire and one dark shadow' },
  { id: 'yuri', props: 1, desc: 'tough female artillery soldier with orange hair in a bun, military green outfit with orange goggles, heavy grenade launcher resting on her shoulder' },
  { id: 'jauren', desc: 'male arcane scholar summoner with short teal green hair, dark green archivist robe with glowing runes, holding an open floating grimoire with mint light spirits' },
  { id: 'seres', desc: 'stoic female lancer knight with long black hair, golden eyes, dark regal armor with violet cape, long dark spear with light and shadow energy tip' },
  { id: 'alucia', desc: 'regal queen of playing cards with fiery red hair and violet eyes, elegant crimson and black royal suit, elegant gown coat, throwing glowing playing cards surrounded by fire and lightning' },
  { id: 'mercireless', desc: 'pale sinister male dark summoner with long messy black hair, dark grey and black layered robes, holding a huge open demonic grimoire with glowing green sigils, dark aura wisps' },
];

const ENEMIES = [
  { id: 'imp', desc: 'small mischievous fire demon imp, ashen red skin, small bat wings, curved horns, flaming tail, hunched pose' },
  { id: 'stalker', desc: 'sleek shadow beast predator, violet purple fur, single glowing yellow eye, long claws, hunched lurking pose' },
  { id: 'brute', desc: 'massive stone golem brute demon, mossy green rock body, glowing cracks, huge arms, small deep-set eyes' },
  { id: 'caster', desc: 'floating demonic eyeball creature with pink membrane, dark tentacle lashes beneath, arcane purple magic aura' },
  { id: 'boss', desc: 'huge horned demon king, crimson skin, massive dark wings, crown of black horns, burning eyes, armored legs, menacing pose' },
];

const POSES = [
  { suffix: '', action: 'standing ready battle stance, weapon held at the ready, confident look' },
  { suffix: '-atk', action: 'dynamic attacking action pose mid-combat, striking forward with the weapon, energetic motion' },
];

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'utf8', timeout: 180000 });
}

async function main() {
  const jobs = [];
  for (const h of HEROES) {
    for (const p of POSES) {
      jobs.push({ file: path.join(RAW, `${h.id}${p.suffix}.png`), prompt: `${STYLE}, ${h.desc}, ${p.action}` });
    }
  }
  for (const e of ENEMIES) {
    jobs.push({ file: path.join(RAW, `enemy-${e.id}.png`), prompt: `${STYLE}, ${e.desc}` });
  }

  let ok = 0;
  for (const job of jobs) {
    if (fs.existsSync(job.file) && fs.statSync(job.file).size > 40000) {
      console.log(`skip ${path.basename(job.file)}`);
      ok++;
      continue;
    }
    let done = false;
    for (let attempt = 1; attempt <= 3 && !done; attempt++) {
      const partFile = `${job.file}.part`;
      try {
        run('z-ai', ['image', '-p', job.prompt, '-o', partFile, '-s', '768x1344']);
        const size = fs.existsSync(partFile) ? fs.statSync(partFile).size : 0;
        if (size > 40000) {
          fs.renameSync(partFile, job.file);
          console.log(`OK ${path.basename(job.file)} (${Math.round(size / 1024)} KB)`);
          ok++;
          done = true;
        } else {
          throw new Error('archivo vacío');
        }
      } catch (err) {
        console.log(`retry ${path.basename(job.file)} intento ${attempt}: ${String(err.message).slice(0, 90)}`);
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }
  console.log(`LISTO ${ok}/${jobs.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
