#!/usr/bin/env bash
# Secret scanner for this repo (security lap 2026-11, L7b-03). A site copy of
# sage-server scripts/check-secrets.sh: this repo is PUBLIC, so anything
# committed is world-readable at once and stays in history.
#
# .githooks/pre-commit runs it with --staged and fails loudly when it is
# missing (it used to skip silently: this file never existed here). CI runs
# gitleaks itself (deploy-protection.yml, the `test` job), pinned by version
# and checksum.
#
#   scripts/check-secrets.sh            scan the working tree
#   scripts/check-secrets.sh --staged   scan what is staged (the pre-commit hook)
#
# Uses gitleaks if installed (config .gitleaks.toml, reviewed false positives
# .gitleaksignore), else a small grep ruleset over the tracked files.
# Exit 1 on any hit.
set -euo pipefail

MODE=${1:-}

if command -v gitleaks >/dev/null 2>&1; then
  echo "[check-secrets] using gitleaks ($(gitleaks version 2>/dev/null | head -1))"
  GL_OPTS=(--no-banner --redact --exit-code 1 --config .gitleaks.toml --gitleaks-ignore-path .gitleaksignore)
  if [ "$MODE" = "--staged" ]; then
    if gitleaks git --help >/dev/null 2>&1; then
      gitleaks git --pre-commit --staged "${GL_OPTS[@]}" .
    else
      gitleaks protect --staged "${GL_OPTS[@]}"   # gitleaks < 8.19
    fi
  elif gitleaks dir --help >/dev/null 2>&1; then
    gitleaks dir . "${GL_OPTS[@]}"
  else
    gitleaks detect --no-git --source . "${GL_OPTS[@]}"   # gitleaks < 8.19
  fi
  exit $?
fi

echo "[check-secrets] gitleaks not installed — falling back to grep heuristics"
echo "  Install: https://github.com/gitleaks/gitleaks/releases"
echo ""

# Minimum viable fallback: look for obvious high-entropy API-key patterns
# in tracked and staged files (git ls-files), binaries skipped.
# Does NOT scan history — gitleaks is strictly better for that.
PATTERNS=(
  'AKIA[0-9A-Z]{16}'                                      # AWS access key
  'sk-ant-api03-[A-Za-z0-9_-]{20,}'                        # Anthropic API key
  'sk-proj-[A-Za-z0-9_-]{20,}'                             # OpenAI project key
  'sk_live_[0-9a-zA-Z]{24,}'                               # Stripe live key
  'xox[baprs]-[0-9a-zA-Z-]{20,}'                           # Slack token
  'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.'         # JWT (heuristic)
  'BEGIN (RSA|OPENSSH|PRIVATE|EC|DSA) PRIVATE KEY'         # PEM private keys
  'ghp_[A-Za-z0-9]{36}'                                    # GitHub PAT classic
  'github_pat_[A-Za-z0-9_]{40,}'                           # GitHub PAT fine-grained
)

HITS=0

# The tracked (and staged) files, binaries skipped. A hit prints file:line
# only, never the matching text (output can reach logs and transcripts).
for pattern in "${PATTERNS[@]}"; do
  if git rev-parse --git-dir >/dev/null 2>&1; then
    found=$(git ls-files -z | xargs -0 -r grep -nIE -- "$pattern" 2>/dev/null | cut -d: -f1,2 || true)
  else
    # No git context (a tarball): the tree, without dependencies and output.
    found=$(grep -rnIE --exclude-dir={node_modules,.git,build} -- "$pattern" . 2>/dev/null | cut -d: -f1,2 || true)
  fi
  if [ -n "$found" ]; then
    echo "$found" | sed 's/^/  possible secret: /'
    HITS=$((HITS + 1))
  fi
done

if [ "$HITS" -gt 0 ]; then
  echo ""
  echo "[check-secrets] $HITS pattern(s) matched — review above, or install gitleaks for a proper scan."
  exit 1
fi

echo "[check-secrets] no high-entropy API-key patterns found"
exit 0
