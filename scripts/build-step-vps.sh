#!/usr/bin/env bash
# Build a pinned source revision on the deployment host without touching Git.
set -Eeuo pipefail
TARGET=${1:?Pass the full reviewed release commit SHA}
[[ "$TARGET" =~ ^[0-9a-f]{40}$ ]] || { echo "Expected full commit SHA" >&2; exit 1; }
DEST="/opt/navorika/bin/step-to-obj-$TARGET"
TMP=$(mktemp -d)
trap 'rm -rf -- "$TMP"' EXIT
git archive "$TARGET" src/lib/converters/step-3dpdf/native/step-to-obj.cpp public/examples/six-hole-flange.step | tar -x -C "$TMP"
LIBDIR="/usr/lib/$(/usr/bin/gcc -print-multiarch)"
if [[ -f "$LIBDIR/libTKDESTEP.so" ]]; then
  LIBS=(-lTKDESTEP -lTKXSBase)
else
  LIBS=(-lTKSTEP -lTKSTEPBase -lTKSTEPAttr -lTKSTEP209 -lTKXSBase)
fi
# Reuse an existing immutable version only if it still converts successfully.
if [[ ! -e "$DEST" ]]; then
  /usr/bin/g++ -std=c++17 -O2 -I/usr/include/opencascade \
    "$TMP/src/lib/converters/step-3dpdf/native/step-to-obj.cpp" -o "$TMP/step-to-obj" \
    "${LIBS[@]}" -lTKMesh -lTKTopAlgo -lTKGeomAlgo -lTKBRep -lTKGeomBase -lTKG3d -lTKG2d -lTKMath -lTKernel
  "$TMP/step-to-obj" "$TMP/public/examples/six-hole-flange.step" "$TMP/flange.obj" >&2
  test -s "$TMP/flange.obj"
  install -d /opt/navorika/bin
  # No replacement of a binary a running/rollback release may still use.
  candidate=$(mktemp /opt/navorika/bin/.step-to-obj.XXXXXX)
  trap 'rm -rf -- "$TMP"; rm -f -- "$candidate"' EXIT
  install -m 755 "$TMP/step-to-obj" "$candidate"
  ln -T "$candidate" "$DEST"
  rm -f -- "$candidate"
else
  "$DEST" "$TMP/public/examples/six-hole-flange.step" "$TMP/flange.obj" >&2
  test -s "$TMP/flange.obj"
fi
printf '%s\n' "$DEST"
