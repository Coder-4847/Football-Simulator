#!/usr/bin/env bash
# Downloads the raw source data used by build_body.py and build_motion.py into tools/.cache (not committed).
set -euo pipefail
cd "$(dirname "$0")"; mkdir -p .cache/tg .cache/cmu; cd .cache
MH=https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data
CMU=https://raw.githubusercontent.com/una-dinosauria/cmu-mocap/master/data
curl -sfLo mh_base.obj "$MH/3dobjs/base.obj"
for f in default.mhskel default_weights.mhw; do curl -sfLo "$f" "$MH/rigs/$f"; done
for t in caucasian-male-young african-male-young asian-male-young universal-male-young-averagemuscle-averageweight universal-male-young-maxmuscle-averageweight universal-male-young-averagemuscle-minweight proportions/male-young-averagemuscle-averageweight-idealproportions; do
  curl -sfLo "tg/$(basename "$t").target" "$MH/targets/macrodetails/$t.target"; done
for t in head/head-round head/head-oval head/head-square head/head-rectangular head/head-fat-incr head/head-age-incr nose/nose-scale-horiz-incr nose/nose-volume-incr nose/nose-hump-incr nose/nose-scale-vert-incr nose/nose-width1-incr mouth/mouth-scale-horiz-incr mouth/mouth-upperlip-volume-incr mouth/mouth-lowerlip-volume-incr chin/chin-prominent-incr chin/chin-height-incr chin/chin-width-incr eyebrows/eyebrows-trans-down eyebrows/eyebrows-angle-down cheek/l-cheek-bones-incr cheek/r-cheek-bones-incr forehead/forehead-trans-forward neck/neck-scale-horiz-incr; do
  curl -sfLo "tg/$(basename "$t").target" "$MH/targets/$t.target"; done
for s in 008:1 009:12 010:6 011:1 013:42 016:58 033:2 035:34 038:4 049:6 069:75 074:20 075:20 077:16 079:94 080:46 087:3 090:18 102:33 104:53 105:62 114:2 124:12 127:38 140:9 141:34 143:42; do
  d=${s%:*}; p=$(printf %02d $((10#$d))); for i in $(seq 1 "${s#*:}"); do echo "$CMU/$d/${p}_$(printf %02d "$i").bvh"; done
done | (cd cmu && xargs -P 16 -n 1 curl -sfLO)
mkdir -p sound; OGA=https://opengameart.org/sites/default/files
curl -sfLo sound/cheer.zip "$OGA/gregor_quendel_-_free_crowd_cheering_sounds_-_mp3.zip" && unzip -qo sound/cheer.zip -d sound && rm sound/cheer.zip
curl -sfLo sound/applause.wav "$OGA/applause-clapping-church-crowd-immersive.wav"
