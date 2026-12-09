#!/usr/bin/env bash
# Ottimizza i GLB generati (es. da Meshy) → public/models/. NON ancora provato: mancano i file sorgente.
# Uso: tools/ottimizza-glb.sh percorso/salame.glb percorso/formaggio.glb
# Poi in config/pubblico.json: "modelli3d": "glb". Se i file mancano o non caricano, la pagina usa i modelli procedurali.
# Eventuali piani d'appoggio ricostruiti per errore vanno tolti prima a mano (es. in Blender).
set -euo pipefail
for coppia in "salame:$1" "formaggio:$2"; do
  nome="${coppia%%:*}"; sorgente="${coppia#*:}"
  npx --yes @gltf-transform/cli optimize "$sorgente" "public/models/$nome.glb" \
    --compress meshopt --texture-compress webp --texture-size 1024
  ls -la "public/models/$nome.glb"
done
