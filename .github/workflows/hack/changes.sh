#!/usr/bin/env bash
# Decides which of the slow jobs a change needs, and writes each answer to
# GITHUB_OUTPUT:
#
#   rust     CI's Rust jobs, on Windows and macOS
#   notices  CI's third-party notices job
#   codeql   the languages CodeQL reads in the Security workflow, as JSON. A
#            pull request gets every one: the ruleset on main blocks a merge
#            while any language main has results for has none for the pull
#            request.
#
# A pull request compares with its base, and a push with the commit before it.
# Anything else runs every job, and so do a release's checks and a commit that
# can't be compared. The lists below name only paths that can't affect a job, so
# a new file or folder runs it until someone adds it here.
#
#   (no argument)  reads EVENT, BEFORE, and RELEASE_REF, in the checkout
#   test           checks what a set of changes runs
set -euo pipefail

out() { echo "$1=$2" | tee -a "${GITHUB_OUTPUT:-/dev/null}"; }

every='["rust", "javascript-typescript", "actions"]'

# A change to CI itself, or to this script, runs everything.
ci='^\.github/workflows/(ci\.yml|security\.yml|hack/changes\.sh)$'

# The Rust jobs check this data, which the engine writes for the website.
engine_data='^site/src/generated/'

# Read by no job this script gates, but for engine_data.
docs='^(docs/|site/|\.github/|\.idea/|\.run/|[^/]+\.md$|LICENSE|deny\.toml$|\.gitignore$|\.editorconfig$|\.markdownlint|\.prettier|eslint\.config\.js$)'
# Housekeeping scripts and notices data the Rust jobs don't run.
not_rust='^(about\.toml$|hack/(notices|ui-packages|sbom|app-icon|check-versions|release-|store-|windows-installer-test)|src-tauri/msix/)'
# The notices name packages and crates, never the workspace's own code.
not_notices='(\.rs$|^skills/|^hack/(app-icon|check-versions|cli-smoke|release-|store-|windows-installer-test)|^src-tauri/msix/)'

# What release-please's pull request changes.
release='^(CHANGELOG\.md|Cargo\.(toml|lock)|package(-lock)?\.json|src-tauri/tauri\.conf\.json|docs/release-notes/.*|\.github/release-please-manifest\.json)$'

# decide EVENT reads the changed files from stdin.
decide() {
  local files
  files=$(cat)
  # left PATTERN... succeeds when a file matches none of the patterns.
  left() { grep -vE "$(IFS='|' && echo "$*")" <<<"$files" >/dev/null; }

  if [[ -z $files ]] || grep -qE "$ci" <<<"$files"; then
    out rust true
    out notices true
    out codeql "$every"
    return
  fi
  # CodeQL's Rust analysis takes longer than every other check together, so a
  # push to main runs it only when a Rust file changed.
  if [[ $1 != push ]] || grep -qE '\.rs$' <<<"$files"; then
    out codeql "$every"
  else
    out codeql '["javascript-typescript", "actions"]'
  fi
  # A merged release pull request passed every job, and its merge starts the
  # release workflow, which runs them all again on this commit.
  if [[ $1 == push ]] && ! left "$release" && grep -q '^\.github/release-please-manifest\.json$' <<<"$files"; then
    out rust false
    out notices false
    return
  fi
  if grep -qE "$engine_data" <<<"$files" || left "$docs" "$not_rust"; then out rust true; else out rust false; fi
  if left "$docs" "$not_notices"; then out notices true; else out notices false; fi
}

changes() {
  local base=
  # A called workflow sees its caller's event, so the release comes first.
  if [[ -n $RELEASE_REF ]]; then
    :
  elif [[ $EVENT == pull_request ]]; then
    # The merge commit's first parent is the base branch.
    base=HEAD^1
  elif [[ $EVENT == push && ! $BEFORE =~ ^0*$ ]]; then
    base=$BEFORE
  fi
  if [[ -n $base ]] && git cat-file -e "$base^{commit}" 2>/dev/null; then
    # Without renames, a moved file counts at both its paths.
    git diff --name-only --no-renames "$base" HEAD | decide "$EVENT"
  else
    decide "$EVENT" </dev/null
  fi
}

selftest() {
  local GITHUB_OUTPUT=/dev/null all='true true rust' some='true true -' none='false false -'
  # A pull request always gets the Rust analysis, so these say rust.
  local pr_some='true true rust' pr_none='false false rust'
  local c name event files want got
  local cases=(
    "docs alone|pull_request|README.md docs/design.md docs/themes/creating-a-theme.md|false false rust"
    "the website alone|push|site/src/pages.ts site/package-lock.json site/astro.config.mjs|$none"
    "the website's engine data|pull_request|site/src/generated/core.json|true false rust"
    "another workflow|push|.github/workflows/pages.yml .github/dependabot.yml|$none"
    "CI itself|pull_request|.github/workflows/ci.yml|$all"
    "the Security workflow|pull_request|.github/workflows/security.yml|$all"
    "this script|pull_request|docs/design.md .github/workflows/hack/changes.sh|$all"
    "Rust code|pull_request|crates/polymine-core/src/board.rs|true false rust"
    "Rust code with docs|push|docs/design.md src-tauri/src/app.rs|true false rust"
    "the UI, which the app embeds|pull_request|ui/src/App.svelte|$pr_some"
    "a theme, which Rust tests read|pull_request|ui/src/themes/frost/theme.css|$pr_some"
    "the CLI's guide, which the CLI embeds|pull_request|skills/polymine-cli/SKILL.md|true false rust"
    "a crate update|pull_request|Cargo.lock|$pr_some"
    "an npm update|pull_request|package-lock.json|$pr_some"
    "the notices script|pull_request|hack/notices.mjs|false true rust"
    "the SBOM script|pull_request|hack/sbom.mjs hack/ui-packages.mjs|false true rust"
    "the release install test|pull_request|hack/release-install-test.mjs|false false rust"
    "the licenses the notices accept|pull_request|about.toml|false true rust"
    "the smoke test|pull_request|hack/cli-smoke.mjs|true false rust"
    "a file nobody listed|pull_request|something/new.txt|$pr_some"
    "release-please's pull request|pull_request|CHANGELOG.md Cargo.toml Cargo.lock .github/release-please-manifest.json|$pr_some"
    "its merge|push|CHANGELOG.md Cargo.toml Cargo.lock package.json docs/release-notes/v1.0.0.md .github/release-please-manifest.json|$none"
    "its merge with code in it|push|CHANGELOG.md Cargo.toml crates/a/src/b.rs .github/release-please-manifest.json|true true rust"
    "no list of changes|workflow_dispatch||$all"
  )
  for c in "${cases[@]}"; do
    IFS='|' read -r name event files want <<<"$c"
    got=$(tr ' ' '\n' <<<"$files" | sed '/^$/d' | decide "$event")
    got="$(sed -n 's/^rust=//p' <<<"$got") $(sed -n 's/^notices=//p' <<<"$got") $(grep -q '^codeql=.*"rust"' <<<"$got" && echo rust || echo -)"
    [[ $got == "$want" ]] || {
      echo "::error::test: $name gave '$got', expected '$want'" >&2
      exit 1
    }
    echo "ok   $name: $want"
  done

  # A release's checks run everything, whatever started the release.
  got=$(EVENT=push BEFORE=HEAD RELEASE_REF=0123abc changes | paste -sd ' ' -)
  [[ $got == "rust=true notices=true codeql=$every" ]] || {
    echo "::error::test: a release's checks gave '$got'" >&2
    exit 1
  }
  echo "ok   a release's checks run every job"
  echo "All changes tests passed"
}

case ${1:-} in
'') changes ;;
test) selftest ;;
*)
  echo "usage: changes.sh [test]" >&2
  exit 2
  ;;
esac
