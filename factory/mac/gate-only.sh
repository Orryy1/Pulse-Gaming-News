#!/bin/bash
# Only what came through the merge gate goes live (8 Dec 2026: 499249b8d was copied to the Mac by hand, skipping the gate
# and review, and crashed the factory every ten minutes until the 9 Dec rollback). The gate's merges into claude/stage are
# two-parent commits with the subject "Merge <branch> into claude/stage (merge gate)" (src/tools/merge-gate.ts).
# A guard against accidents and stray copies, not against someone set on faking a subject. There is deliberately no
# override: a broken gate is fixed, never stepped round. Used by mac/deploy.sh (PC) and mac/post-receive (Mac).
#   gate_rev <git-dir> <rev>          exit 0 when <rev> is a merge-gate commit
#   gate_range <git-dir> <old> <new>  exit 0 when every first-parent commit after <old> up to <new> is one
gate_rev() {
  local subject parents
  subject=$(git --git-dir="$1" log -1 --format=%s "$2" 2>/dev/null) || return 1
  parents=$(git --git-dir="$1" log -1 --format=%p "$2" 2>/dev/null | wc -w | tr -d ' ')
  [ "$parents" = 2 ] || return 1
  case "$subject" in
    "Merge claude/"*" into claude/stage (merge gate)") return 0 ;;
  esac
  return 1
}
gate_range() {
  local c list
  gate_rev "$1" "$3" || return 1
  case "$2" in *[!0]*) ;; *) return 0 ;; esac
  list=$(git --git-dir="$1" rev-list --first-parent "$2..$3" 2>/dev/null) || return 1
  for c in $list; do gate_rev "$1" "$c" || return 1; done
  return 0
}
