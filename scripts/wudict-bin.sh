#!/usr/bin/env bash

wudict_bin() (
  # A subshell keeps resolver failures and shell options local to this call.
  set -e
  local version wudict_repo repo_root
  repo_root="$PWD"
  wudict_repo="${WUDICT_REPO:-wuweidict/wudict}"
  fail() { printf '%s\n' "$*" >&2; exit 1; }
  if [[ -n "${WUDICT_BIN:-}" ]]; then
    [[ -f "$WUDICT_BIN" && -x "$WUDICT_BIN" ]] || fail "WUDICT_BIN=$WUDICT_BIN is not executable"
    printf '%s\n' "$WUDICT_BIN"
    return
  fi

  version="${WUDICT_VERSION:-$(tr -d '[:space:]' < WUDICT_VERSION)}"
  local mode="${WUDICT_BUILD:-release}" os arch
  local dir="$repo_root/.cache/wudict/$version-$mode"
  local bin="$dir/wudict"
  if [[ -f "$bin" && -x "$bin" ]]; then
    printf '%s\n' "$bin"
    return
  fi

  [[ ! -d "$bin" ]] || fail "cache destination $bin is a directory"

  case "$(uname -s)" in
    Linux) os=linux ;;
    Darwin) os=darwin ;;
    *) fail "unsupported OS $(uname -s): set WUDICT_BIN" ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) arch=amd64 ;;
    aarch64 | arm64) arch=arm64 ;;
    *) fail "unsupported CPU $(uname -m): set WUDICT_BIN" ;;
  esac

  mkdir -p "$dir" || exit 1
  local staging
  staging="$(mktemp -d "$dir/.build.XXXXXXXX")" || exit 1
  trap 'rm -rf -- "$staging"' EXIT

  case "$mode" in
    release)
      # Releases ship only -cgo binaries (docs/wudict-notes.md, Q0); they run on glibc hosts.
      local url="https://github.com/$wudict_repo/releases/download/$version/wudict-$os-$arch-cgo"
      echo >&2 "downloading $url"
      curl -fL --proto '=https' --retry 3 -o "$staging/wudict" "$url" \
        || fail "download failed; try WUDICT_BUILD=source or set WUDICT_BIN"
      chmod +x "$staging/wudict" || exit 1
      ;;
    source)
      # Same build as the image (docs/adr/0002-build-wudict-from-source.md).
      command -v go >/dev/null || fail "WUDICT_BUILD=source needs Go (version in wuDict's go.mod)"
      local src="$staging/src"
      echo >&2 "building wuDict $version from source (purego)"
      git clone --quiet --depth 1 --branch "$version" "https://github.com/$wudict_repo.git" "$src" || exit 1
      (cd "$src" && CGO_ENABLED=0 go build -buildvcs=false -trimpath -tags purego \
        -ldflags "-s -w -X github.com/wuweidict/wudict/internal/cli.Version=$version" \
        -o "$staging/wudict" .) || exit 1
      ;;
    *) fail "WUDICT_BUILD must be release or source" ;;
  esac
  # Name the parent so mv cannot descend into a directory named wudict.
  mv -f "$staging/wudict" "$dir/" || exit 1
  printf '%s\n' "$bin"
)
