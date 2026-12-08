#!/bin/bash
# Genera los 34 retratos anime IA (10 heroes base + 24 skins) para Age of Defenders.
# Estilo anclado a las referencias subidas por el usuario (ilustracion anime, cel shading,
# fondo gris claro liso, arte de personaje nítido).
set -u
OUT=/home/z/my-project/aod-portraits-raw
mkdir -p "$OUT"
LOG="$OUT/gen.log"
: > "$LOG"

STYLE="anime illustration, cel shaded, dark fantasy, clean very light gray plain background, three-quarter body shot, sharp lineart, vibrant colors, high quality detailed character art"

jobs_list=(
"alise|young anime gunslinger woman, long flowing white hair with pale lavender inner gradient, light blue eyes, confident smirk, dark purple fitted combat coat with gold trim and sun emblem, aiming upward with dual glowing orange-white energy pistols, orange fire embers floating around her|$STYLE"
"alise-crimson|young anime gunslinger woman, long flowing white hair, light blue eyes, crimson red ceremonial dress of the sun order with gold ornaments and white cape, dual glowing scarlet-gold energy pistols, burning sun halo behind her|$STYLE"
"alise-midnight|young anime gunslinger woman, long flowing pale blonde hair, glowing blue eyes, dark navy blue night military uniform of Drearia with silver buttons, dual glowing ice-blue energy pistols, moonlit night aura|$STYLE"
"aria|agile anime kunoichi girl, long crimson red hair tied with white ribbon, pale silver eyes, black and dark red shinobi outfit with long scarf, throwing multiple ice-blue glowing shurikens, frost crystals and snowflakes swirling|$STYLE"
"aria-azure|agile anime kunoichi girl, long blue hair, pale blue eyes, blue ice clan outfit with white fur trim and lotus ornament, throwing glowing sapphire shurikens, frozen lotus flowers around her|$STYLE"
"aria-onyx|agile anime kunoichi girl, long dark crimson hair, glowing pink eyes, black infiltration suit with crimson sash and face mask pulled down, throwing black-red shadow shurikens, dark smoke wisps|$STYLE"
"erian|young male anime martial artist, messy pink hair, fierce red eyes, dark purple sleeveless gi with bandaged fists, electrified gauntlets crackling with bright yellow lightning, dynamic fighting stance|$STYLE"
"erian-sakura|young male anime martial artist, messy pink hair, red eyes, pink and white sakura dojo training uniform with black belt, fists wrapped in glowing pink electrified wraps, cherry blossom petals flying|$STYLE"
"erian-violet|young male anime martial artist, wavy violet purple hair, golden eyes, experimental dark combat suit with glowing purple circuit lines, gauntlets emitting violet plasma lightning|$STYLE"
"elian|graceful anime sword dancer girl, long pink hair in high ponytail, red eyes, dark purple armor dress with gold accents, dual glowing white-gold swords crossed in radiant slash, beams of holy light|$STYLE"
"elian-ivory|graceful anime sword dancer girl, long platinum white hair, golden eyes, white and ivory ceremonial knight armor with gold filigree, dual elegant glowing swords, marble cathedral light rays|$STYLE"
"elian-rose|graceful anime sword dancer girl, long rose pink hair, glowing rose-red eyes, black dress with deep red rose ornaments and torn red moon cape, dual black swords with rose-red glow, red moon behind|$STYLE"
"nova|cool anime sniper young man, golden blond hair, sharp ice-blue eyes, black navy tactical long coat with high collar, aiming a futuristic void rifle with purple dark-energy scope, small swirling black hole orb floating beside him|$STYLE"
"nova-gold|cool anime sniper young man, golden blond hair, blue eyes, golden royal guard gala uniform with white epaulettes and medals, ornate gold rifle, royal golden aura and floating medals|$STYLE"
"nova-cobalt|cool anime sniper young man, dark cobalt blue hair, glowing cyan eyes, cobalt and black stealth assault camouflage suit, matte black rifle with blue energy core, night surveillance drones around|$STYLE"
"lucia|gentle anime summoner girl, long light blue hair with star hairpins, mint green eyes, starry navy blue dress with constellation patterns, palm raised summoning glowing pink star spirits orbiting around her hand|$STYLE"
"lucia-pearl|gentle anime summoner girl, long pearl white hair, green eyes, white lunar priestess robe with pearl ornaments and veil, summoning silver moon spirits, crescent moon halo|$STYLE"
"lucia-aqua|gentle anime summoner girl, long aqua blue hair, green eyes, deep sea diving suit with glass bubble helmet open, glowing turquoise water spirits swimming around, bubbles|$STYLE"
"dhan|stoic anime executioner man, slick silver-gray hair, glowing red eyes, long black executioner coat with three-color trim of red purple and white, dual ornate desert eagle pistols, three flames of red purple and gold orbiting him|$STYLE"
"dhan-ash|stoic anime executioner man, white ash-blond hair, ember orange eyes, white ash executioner long coat with burned edges, dual silver pistols, drifting white ash and orange embers|$STYLE"
"dhan-crimson|stoic anime duelist man, slick dark red hair, glowing crimson eyes, elegant crimson red duelist suit with black gloves, dual engraved red-gold pistols, red rose petals and smoke|$STYLE"
"yuri|bold anime heavy gunner girl, short orange hair under black military beret, green eyes, olive military jacket with ammo belts, resting a massive grenade launcher on her shoulder, orange explosions and dust behind|$STYLE"
"yuri-olive|bold anime heavy gunner girl, short olive-green hair, green eyes, olive green campaign uniform with scarf and goggles, heavy mortar launcher, green signal flares|$STYLE"
"yuri-blaze|bold anime heavy gunner girl, long fiery orange hair, amber eyes, dark heat-resistant suit with orange glowing lines, heavy flame launcher, blazing fire swirl|$STYLE"
"jauren|mysterious anime spellcaster boy, dark green messy hair, sky blue eyes, dark emerald hooded robe with page ornaments, a huge floating ancient grimoire with glowing green pages, dark wispy spirits emerging from the book|$STYLE"
"jauren-emerald|mysterious anime spellcaster boy, emerald green hair, gold eyes, emerald archivist robe with golden clasps and library sash, floating grimoire with golden glowing pages, green ink runes|$STYLE"
"jauren-shadow|mysterious anime spellcaster boy, black hair, glowing pink eyes, black shadow order robe with pink stitching, floating black grimoire with pink glowing pages, pink shadow spirits|$STYLE"
"seres|imposing anime lancer knight, short black hair, golden glowing eyes, heavy dark plate armor with gold trim, long black and gold halberd lance planted on the ground, eclipse halo of light and darkness behind|$STYLE"
"seres-silver|imposing anime lancer knight, silver-white short hair, calm blue eyes, polished silver moon royal knight armor with blue cape, long silver lance, moonlight glow|$STYLE"
"seres-obsidian|imposing anime lancer knight, black hair, glowing red eyes, black obsidian demon armor with jagged edges and red glowing cracks, long black lance with red demon core, dark red aura|$STYLE"
"alucia-joker|young anime card magician girl, long crimson red hair with ahoge, purple eyes, playful smirk, golden infernal casino gala tailcoat with black and gold joker motifs, fanning glowing golden burning playing cards, golden lightning sparks|$STYLE"
"alucia-white|young anime card magician girl, long crimson red hair with ahoge, purple eyes, elegant white inverted court dress with red ribbons, fanning glowing white playing cards with red fire, white lightning sparks|$STYLE"
"mercireless-ash|young anime male summoner, messy ash-gray hair, dark eyes, worn gray-green cloak over dark clothes, right hand skeletal claw with pale green hellfire, floating scorched grimoire book with chains and faint green runes|$STYLE"
"mercireless-void|young anime male summoner, black hair with white streak, pitch black sclera eyes, black void armor with torn deep purple cape, right hand skeletal claw with intense green soul fire and orange flames, large floating awakened grimoire with horns chains and glowing red runes, white wind swirl|$STYLE"
)

MAXPAR=4
count=0
idx=0
total=${#jobs_list[@]}
pids=()
for entry in "${jobs_list[@]}"; do
  name="${entry%%|*}"
  rest="${entry#*|}"
  prompt="${rest%|*}"
  style="${rest##*|}"
  out="$OUT/$name.png"
  idx=$((idx+1))
  if [ -s "$out" ]; then
    echo "[$idx/$total] SKIP $name (ya existe)" >> "$LOG"
    continue
  fi
  echo "[$idx/$total] GEN $name ..." >> "$LOG"
  z-ai image -p "$prompt, $style" -o "$out" -s 864x1152 >> "$LOG" 2>&1 &
  pids+=($!)
  count=$((count+1))
  if [ "$count" -ge "$MAXPAR" ]; then
    wait -n 2>/dev/null || wait
    count=$((count-1))
  fi
done
wait
echo "TODAS LAS IMAGENES TERMINADAS" >> "$LOG"
