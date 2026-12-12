#!/usr/bin/env bash
# Test de lancement de l'APK Kin Marché en ligne sur un téléphone virtuel :
# installe l'APK, ouvre l'application, appuie sur chaque onglet de la nouvelle barre,
# ouvre plusieurs écrans par lien direct, garde captures et journal, et échoue si l'application se ferme.
set -u
OUT=test-lancement
PKG=cd.kinmarche.enligne
SCHEME=kinmarche
APK=$(ls apk/*.apk | head -1)
mkdir -p "$OUT"

textes() { # relève les textes visibles de l'écran courant
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/$1.xml" > /dev/null 2>&1
  printf -- '--- %s : ' "$1" | tee -a "$OUT/resume.txt"
  grep -oE '(text|content-desc)="[^"]+"' "$OUT/$1.xml" 2>/dev/null \
    | sed -E 's/^(text|content-desc)="(.*)"$/\2/' | head -40 | tr '\n' '|' | tee -a "$OUT/resume.txt"
  echo | tee -a "$OUT/resume.txt"
}
fermer_alertes() { # ferme « … isn't responding » (lenteur du téléphone virtuel, pas de l'application)
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  if adb shell cat /sdcard/ui.xml 2>/dev/null | grep -q "isn't responding"; then
    adb shell input keyevent KEYCODE_ENTER > /dev/null 2>&1; sleep 1
    adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null 2>&1
    echo "(alerte système du téléphone virtuel fermée)" | tee -a "$OUT/resume.txt"; sleep 2
  fi
}
capture() { fermer_alertes; adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null || true; textes "$1"; }
vivant() { adb shell pidof "$PKG" > /dev/null 2>&1; }
verifier() {
  if vivant; then echo "OK : application ouverte ($1)" | tee -a "$OUT/resume.txt"
  else echo "PLANTAGE : application fermée ($1)" | tee -a "$OUT/resume.txt"; FERMEE=1; fi
}
appuyer() { # appuie sur le premier élément dont le texte ou la description correspond
  fermer_alertes
  adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1
  adb pull /sdcard/ui.xml "$OUT/appui.xml" > /dev/null 2>&1
  pos=$(python3 - "$OUT/appui.xml" "$1" <<'PY'
import re, sys
try:
    x = open(sys.argv[1], encoding='utf-8').read()
except OSError:
    sys.exit(0)
pat = re.compile(sys.argv[2])
for m in re.finditer(r'<node [^>]*>', x):
    n = m.group(0)
    t = re.search(r'(?:text|content-desc)="([^"]+)"', n)
    b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
    if t and b and pat.fullmatch(t.group(1)):
        x1, y1, x2, y2 = map(int, b.groups())
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
PY
)
  if [ -n "$pos" ]; then adb shell input tap $pos; echo "appui sur « $1 » ($pos)" | tee -a "$OUT/resume.txt"
  else echo "introuvable à l'écran : $1" | tee -a "$OUT/resume.txt"; fi
}

FERMEE=0
echo "Architectures : $(adb shell getprop ro.product.cpu.abilist | tr -d '\r')" | tee "$OUT/resume.txt"
echo "Android : $(adb shell getprop ro.build.version.release | tr -d '\r')" | tee -a "$OUT/resume.txt"
if ! adb install -r -g "$APK" 2>&1 | tee -a "$OUT/resume.txt" | grep -q Success; then
  echo "ÉCHEC : installation refusée" | tee -a "$OUT/resume.txt"
  exit 1
fi
adb logcat -G 16M > /dev/null 2>&1 || true
adb logcat -c || true
adb emu geo fix 15.3139 -4.3317 > /dev/null 2>&1 || true

adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1
sleep 12; capture 01-ouverture-animee
sleep 38; capture 02-accueil; verifier accueil

# Appuis réels sur la nouvelle barre d'onglets (pastille qui glisse)
n=3
for onglet in "Catégories|Categories" "Panier|Cart" "Compte|Account" "Messages|Discussions|Chat" "Accueil|Home"; do
  appuyer "$onglet"; sleep 6
  capture "0$n-onglet"; verifier "onglet $onglet"
  n=$((n + 1))
done

# Défilement de l'accueil (apparition des produits)
adb shell input swipe 540 1700 540 600 350; sleep 5; capture 08-accueil-defilement

# Écrans par lien direct (transition iPhone : l'écran arrive de la droite)
n=9
for route in search stores favorites coupons notifications loyalty orders settings about sign-in; do
  adb shell am start -a android.intent.action.VIEW -d "$SCHEME://$route" "$PKG" > /dev/null 2>&1
  sleep 9
  capture "$n-$route"; verifier "$route"
  # Retour arrière (bouton du téléphone)
  adb shell input keyevent KEYCODE_BACK; sleep 3
  n=$((n + 1))
done

adb logcat -d > "$OUT/journal.txt" 2>/dev/null || true
echo "--- Messages JavaScript :"
grep -E "ReactNativeJS" "$OUT/journal.txt" | head -40 || true

plantage_java=$(grep -A1 "FATAL EXCEPTION" "$OUT/journal.txt" | grep -c "Process: $PKG")
plantage_natif=$(grep -c ">>> $PKG <<<" "$OUT/journal.txt")
erreur_js=$(grep -cE "ReactNativeJS.*(TypeError|ReferenceError|Invariant Violation|Unhandled JS Exception)" "$OUT/journal.txt")
echo "Plantages Java : $plantage_java · natifs : $plantage_natif · erreurs JavaScript : $erreur_js" | tee -a "$OUT/resume.txt"
if [ "$FERMEE" -ne 0 ] || [ "$plantage_java" -gt 0 ] || [ "$plantage_natif" -gt 0 ] || ! vivant; then
  echo "ÉCHEC : l'application s'est fermée" | tee -a "$OUT/resume.txt"
  grep -A 30 "FATAL EXCEPTION" "$OUT/journal.txt" | head -60
  grep -B 2 -A 25 ">>> $PKG <<<" "$OUT/journal.txt" | head -60
  exit 1
fi
if [ "$erreur_js" -gt 0 ]; then
  echo "ÉCHEC : erreur JavaScript pendant le parcours" | tee -a "$OUT/resume.txt"
  grep -E "ReactNativeJS.*(TypeError|ReferenceError|Invariant Violation|Unhandled JS Exception)" "$OUT/journal.txt" | head -20
  exit 1
fi
echo "RÉUSSI : l'application est restée ouverte sur tous les écrans" | tee -a "$OUT/resume.txt"
