#!/usr/bin/env bash
# 8Ballers.org automatic backups: the game database, the forum database, the forum files and the server settings.
#   bash backup.sh install          turns on a backup every night at 4:20am (UK time) and makes the first one now
#   8ballers-backup status          shows the last backup and the ones that are kept
#   8ballers-backup run             makes a backup now
#   8ballers-backup restore FILE    puts the game, the forum or both back to how they were (asks first)
# Nothing is stopped or locked while a backup runs. It uses only spare power, and it never fills the disk.
set -Eeuo pipefail
umask 077
export LC_ALL=C PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
CONF=${BACKUP_CONF:-/etc/8ballers-backup.conf}
DIR=/var/backups/8ballers       # where backups are kept (only root can open it)
STATE=/var/lib/8ballers-backup  # the small status file the MCP reads
SERVICE=8ballers                # the game
FORUM=/var/www/forum            # the forum folder
DAYS=7                          # keep this many daily backups
WEEKS=4                         # and this many weekly ones
MAX_MB=4000                     # all backups together never use more than this
FREE_PCT=15                     # always leave this much of the disk empty (and at least 1 GB)
if [ -r "$CONF" ]; then . "$CONF"; fi
STATUS=$STATE/backup-status.json
SELF=/usr/local/sbin/8ballers-backup
WORK='' STEP='starting' T0=$(date +%s)

say() { printf '%s\n' "$*"; }
free_mb() { df -Pm "$DIR" | awk 'NR==2{print $4}'; }
disk_mb() { df -Pm "$DIR" | awk 'NR==2{print $2}'; }
keep_mb() { local k=$(( $(disk_mb) * FREE_PCT / 100 )); if [ "$k" -lt 1024 ]; then k=1024; fi; echo "$k"; }
used_mb() { du -sm "$DIR" | cut -f1; }
list() { find "$DIR" -maxdepth 1 -type f -name '8ballers-*.tar' -printf '%f\n' | sort -r; }
count() { list | wc -l; }
human() { numfmt --to=iec --suffix=B "$1" 2>/dev/null || echo "$1 bytes"; }
# Removes one old backup. It can only ever remove a file with a backup's name, from the backup folder.
drop() { case "$1" in */*) return 1 ;; 8ballers-20*.tar) rm -f -- "${DIR:?}/${1:?}" ;; *) return 1 ;; esac; }
# Removes this run's own temporary folder, and nothing else
clean() { case "$WORK" in "$DIR"/.work.??????|"$DIR"/.restore.??????) rm -rf -- "${WORK:?}" ;; esac; WORK=''; }

# The status file has no private details in it: only times, sizes and a short reason if something went wrong
status() { # ok message size
  local good=0 gsize=0 msg
  mkdir -p "$STATE"; chmod 755 "$STATE"
  if [ "$1" = true ]; then good=$(date +%s); gsize=$3
  elif [ -r "$STATUS" ]; then
    good=$(sed -n 's/.*"good":\([0-9]*\).*/\1/p' "$STATUS"); gsize=$(sed -n 's/.*"size":\([0-9]*\).*/\1/p' "$STATUS")
  fi
  msg=$(printf '%s' "$2" | tr -d '"\\' | tr -c '[:print:]' ' ' | cut -c1-200)
  printf '{"ok":%s,"at":%s,"good":%s,"size":%s,"secs":%s,"count":%s,"total":%s,"message":"%s"}\n' "$1" "$(date +%s)" "${good:-0}" "${gsize:-0}" \
    "$(( $(date +%s) - T0 ))" "$(count)" "$(du -sb "$DIR" | cut -f1)" "$msg" > "$STATUS.new"
  chmod 644 "$STATUS.new"; mv -f "$STATUS.new" "$STATUS"
}
fail() { trap - ERR; say "The backup did not finish: $1" >&2; status false "$1" 0 || true; exit 1; }

# ---------- Finding the two databases ----------
game_db() { # sets PGDB and PGPT. The address is read from the running game and is never shown.
  local pid url rest
  pid=$(systemctl show -p MainPID --value "$SERVICE" 2>/dev/null || echo 0)
  url=${GAME_URL:-}
  if [ -z "$url" ] && [ "${pid:-0}" -gt 0 ]; then url=$(tr '\0' '\n' < "/proc/$pid/environ" | sed -n 's/^DATABASE_URL=//p' || true); fi
  if [ -n "$url" ]; then
    url=${url//[\'\"]/}; rest=${url#*://}; rest=${rest##*@}
    case "${rest%%/*}" in localhost*|127.0.0.1*|'[::1]'*) ;; *) fail 'The game database is not on this server, so it cannot be backed up from here.' ;; esac
    PGPT=$(printf '%s' "${rest%%/*}" | sed -n 's/.*:\([0-9]\{2,5\}\)$/\1/p'); PGPT=${PGPT:-5432}
    PGDB=${rest#*/}; PGDB=${PGDB%%\?*}
    mkdir -p "$STATE"; printf '%s %s\n' "$PGDB" "$PGPT" > "$STATE/game-db"; chmod 600 "$STATE/game-db"
  elif [ -r "$STATE/game-db" ]; then read -r PGDB PGPT < "$STATE/game-db"   # the game is not running: use what was found last time
  else fail 'The game is not running, so its database could not be found.'; fi
  [[ "$PGDB" =~ ^[A-Za-z0-9_.-]+$ ]] || fail 'The name of the game database could not be read.'
}
as_pg() { (cd / && runuser -u postgres -- "$@"); }
cfg() { sed -n "s/^[[:space:]]*\$config\['database'\]\['$1'\][[:space:]]*=[[:space:]]*'\(.*\)';.*/\1/p" "$FORUM/inc/config.php" | tail -1; }
forum_db() { # sets MYDB, MYSQL, MYDUMP and MYOPT
  local h p='' found
  if [ ! -r "$FORUM/inc/config.php" ]; then
    found=$(find /var/www /srv /home /opt -path '*/inc/config.php' 2>/dev/null | sort || true); found=${found%%$'\n'*}; FORUM=${found%/inc/config.php}
  fi
  if [ -z "$FORUM" ] || [ ! -r "$FORUM/inc/config.php" ]; then fail 'The forum folder was not found.'; fi
  MYDB=$(cfg database); [[ "$MYDB" =~ ^[A-Za-z0-9_.-]+$ ]] || fail 'The name of the forum database could not be read.'
  MYSQL=$(command -v mariadb || command -v mysql) || fail 'The forum database program was not found.'
  MYDUMP=$(command -v mariadb-dump || command -v mysqldump) || fail 'The forum database program was not found.'
  MYOPT=()
  if ! "$MYSQL" -e "use \`$MYDB\`" >/dev/null 2>&1; then   # root has no direct way in: use the forum's own login, from a private file
    h=$(cfg hostname)
    case "$h" in *:*) p=${h##*:}; h=${h%%:*} ;; esac
    { echo '[client]'; echo "user=\"$(cfg username)\""; echo "password=\"$(cfg password | sed 's/\\/\\\\/g; s/"/\\"/g')\""; echo "host=${h:-localhost}"; if [ -n "$p" ]; then echo "port=$p"; fi; } > "$WORK/my.cnf"
    MYOPT=("--defaults-extra-file=$WORK/my.cnf")
    "$MYSQL" "${MYOPT[@]}" -e "use \`$MYDB\`" >/dev/null 2>&1 || fail 'Could not open the forum database.'
  fi
}
lock() { mkdir -p "$DIR"; chmod 700 "$DIR"; exec 9> "$DIR/.lock"; if ! flock -n 9; then say 'Another backup is running right now. Try again in a few minutes.'; exit 1; fi; }

# ---------- Keeping the newest ones ----------
rotate() {
  local f d day='' n=0 w wk='' wn=0 all newest
  all=$(list); newest=${all%%$'\n'*}
  while read -r f; do
    d=${f#8ballers-}; d=${d:0:10}
    if [ "$d" = "$day" ]; then drop "$f"; continue; fi   # one for each day: the newest
    day=$d; n=$((n + 1))
    if [ "$n" -le "$DAYS" ]; then continue; fi
    w=$(date -d "$d" +%G-%V)
    if [ "$w" != "$wk" ] && [ "$wn" -lt "$WEEKS" ]; then wk=$w; wn=$((wn + 1)); continue; fi
    drop "$f"
  done <<< "$all"
  while [ "$(used_mb)" -gt "$MAX_MB" ] && [ "$(count)" -gt 2 ]; do drop "$(list | tail -1)"; done
  ln -sfn "$newest" "$DIR/latest.tar"
}

run() {
  local all last need=150 room name set
  trap 'fail "Stopped while $STEP."' ERR
  trap clean EXIT
  lock
  find "$DIR" -maxdepth 1 -type d -name '.work.??????' -exec rm -rf -- {} +   # left over if the server was switched off during a backup
  # Room on the disk: make space by removing the oldest backups (never the newest two). If that is not enough, stop before writing anything.
  all=$(list); last=${all%%$'\n'*}
  if [ -n "$last" ]; then need=$(( $(stat -c %s "$DIR/$last") * 5 / 2 / 1048576 + 100 )); fi
  while [ "$(free_mb)" -lt $(( $(keep_mb) + need )) ] && [ "$(count)" -gt 2 ]; do drop "$(list | tail -1)"; done
  room=$(( $(free_mb) - $(keep_mb) ))
  if [ "$room" -lt "$need" ]; then fail "The disk is too full: $(free_mb) MB left. Nothing was written."; fi
  ulimit -f $(( room * 1024 / 2 ))   # no file may ever grow past the room that is left
  WORK=$(mktemp -d "$DIR/.work.XXXXXX"); mkdir "$WORK/b"; cd "$WORK/b"

  STEP='saving the game database'; game_db
  as_pg pg_dump -Fc -Z6 --lock-wait-timeout=20000 -p "$PGPT" "$PGDB" > game.dump
  pg_restore -l game.dump > "$WORK/toc"
  if ! grep -q 'TABLE DATA public users ' "$WORK/toc"; then fail 'The copy of the game database is not complete.'; fi
  STEP='saving the forum database'; forum_db
  "$MYDUMP" "${MYOPT[@]}" --single-transaction --quick --skip-lock-tables --no-tablespaces --hex-blob --default-character-set=utf8mb4 "$MYDB" | gzip -6 > forum.sql.gz
  gzip -dc forum.sql.gz | tail -c 400 > "$WORK/end"
  if ! grep -q 'Dump completed' "$WORK/end"; then fail 'The copy of the forum database is not complete.'; fi
  STEP='saving the forum files'
  tar -C "$FORUM" --warning=no-file-changed --exclude='./install' --exclude='./admin/backups/*' --exclude='*.log' -czf forum-files.tar.gz . || [ $? -eq 1 ]
  STEP='saving the server settings'
  set=$(cd / && ls -d etc/8ballers* etc/caddy etc/systemd/system/8ballers* 2>/dev/null || true)
  # shellcheck disable=SC2086
  tar -C / -czf settings.tar.gz ${set:-etc/hostname} 2>/dev/null || [ $? -eq 1 ]
  STEP='checking the backup'
  gzip -t forum-files.tar.gz settings.tar.gz
  printf 'Backup of 8Ballers.org, made %s\ngame.dump: the game database\nforum.sql.gz: the forum database\nforum-files.tar.gz: the forum folder\nsettings.tar.gz: server settings\nThis file is private: it holds passwords and email addresses.\n' "$(date)" > READ-ME.txt
  sha256sum game.dump forum.sql.gz forum-files.tar.gz settings.tar.gz > SHA256SUMS
  tar -cf "$WORK/out.tar" READ-ME.txt SHA256SUMS game.dump forum.sql.gz forum-files.tar.gz settings.tar.gz
  mkdir "$WORK/check"; tar -C "$WORK/check" -xf "$WORK/out.tar"; (cd "$WORK/check" && sha256sum -c --quiet SHA256SUMS)
  STEP='putting the backup away'
  name="8ballers-$(date +%Y-%m-%d_%H%M%S)${TAG:-}.tar"
  sync "$WORK/out.tar"; mv "$WORK/out.tar" "$DIR/$name"
  if [ -z "${TAG:-}" ]; then rotate; fi
  cd /; clean
  status true '' "$(stat -c %s "$DIR/$name")"
  say "Backup made: $name ($(human "$(stat -c %s "$DIR/$name")"), $(( $(date +%s) - T0 )) seconds)"
}

show() {
  local ok good msg
  if [ ! -r "$STATUS" ]; then say 'No backup has been made yet.'; return; fi
  ok=$(sed -n 's/.*"ok":\([a-z]*\).*/\1/p' "$STATUS"); good=$(sed -n 's/.*"good":\([0-9]*\).*/\1/p' "$STATUS"); msg=$(sed -n 's/.*"message":"\([^"]*\)".*/\1/p' "$STATUS")
  if [ "${good:-0}" -gt 0 ]; then say "Last good backup: $(TZ=Europe/London date -d "@$good" '+%A %d %B, %H:%M')"; fi
  if [ "$ok" != true ]; then say "PROBLEM with the newest try: $msg"; fi
  say "Backups kept: $(count), using $(used_mb) MB. Free on the disk: $(free_mb) MB of $(disk_mb) MB."
  list | while read -r f; do say "  $f  $(human "$(stat -c %s "$DIR/$f")")"; done
}

restore() {
  local f=${1:-} what ans
  case "$f" in '') say 'Which one? For example: 8ballers-backup restore latest.tar'; show; exit 1 ;; */*) ;; *) f=$DIR/$f ;; esac
  if [ ! -r "$f" ]; then say "That backup was not found: $f"; exit 1; fi
  f=$(readlink -f "$f")
  trap clean EXIT
  WORK=$(mktemp -d "$DIR/.restore.XXXXXX")
  tar -C "$WORK" -xf "$f"
  if ! (cd "$WORK" && sha256sum -c --quiet SHA256SUMS); then say 'This backup file is damaged. Nothing was changed.'; exit 1; fi
  say "Backup: $(basename "$f")"; say 'Put back: 1 = the game (accounts, stats, teams, chat)   2 = the forum (posts and members)   3 = both'
  read -r -p 'Type 1, 2 or 3: ' what; case "$what" in 1|2|3) ;; *) say 'Nothing was changed.'; exit 1 ;; esac
  say 'Everything that happened after this backup was made will be lost. A safety backup of how things are now is made first.'
  read -r -p 'Type RESTORE to go ahead: ' ans; if [ "$ans" != RESTORE ]; then say 'Nothing was changed.'; exit 1; fi
  TAG=-before-restore bash "$0" run
  game_db; forum_db
  if [ "$what" != 2 ]; then
    trap 'systemctl start "$SERVICE"; clean' EXIT
    systemctl stop "$SERVICE"
    if as_pg pg_restore --clean --if-exists --single-transaction --exit-on-error -p "$PGPT" -d "$PGDB" < "$WORK/game.dump"; then say 'The game is back to how it was.'
    else say 'The game could not be put back. Nothing in it was changed.'; exit 1; fi
  fi
  if [ "$what" != 1 ]; then gzip -dc "$WORK/forum.sql.gz" | "$MYSQL" "${MYOPT[@]}" --default-character-set=utf8mb4 "$MYDB"; say 'The forum posts and members are back to how they were.'; fi
  say 'Done.'
}

# ---------- Turning it on ----------
exists() { systemctl cat "$1" >/dev/null 2>&1; }
parts() { # everything the website needs, each one once
  local s; for s in "$SERVICE" caddy mysql mariadb postgresql $(systemctl list-unit-files 'php*-fpm.service' --no-legend 2>/dev/null | awk '{print $1}'); do
    s=${s%.service}; if exists "$s.service" && [ "$(systemctl show -p Id --value "$s.service")" = "$s.service" ]; then echo "$s"; fi; done
}
install_it() {
  local c s
  for c in pg_dump pg_restore flock tar gzip sha256sum runuser systemctl; do if ! command -v "$c" >/dev/null; then say "Missing program: $c. Nothing was changed."; exit 1; fi; done
  tr -d '\r' < "$0" > "$SELF.new"; bash -n "$SELF.new"; chown root:root "$SELF.new"; chmod 755 "$SELF.new"; mv -f "$SELF.new" "$SELF"
  cat > /etc/systemd/system/8ballers-backup.service <<U
[Unit]
Description=8Ballers.org backup
After=network.target
[Service]
Type=oneshot
ExecStart=$SELF run
TimeoutStartSec=2h
# Only spare power: the game and the forum always go first
Nice=19
CPUWeight=1
CPUQuota=40%
IOSchedulingClass=idle
IOWeight=1
MemoryHigh=300M
MemoryMax=500M
OOMScoreAdjust=900
U
  cat > /etc/systemd/system/8ballers-backup.timer <<U
[Unit]
Description=8Ballers.org backup every night
[Timer]
OnCalendar=*-*-* 04:20:00 Europe/London
Persistent=true
[Install]
WantedBy=timers.target
U
  chmod 644 /etc/systemd/system/8ballers-backup.service /etc/systemd/system/8ballers-backup.timer
  # Staying online: everything the site needs starts by itself after a reboot, and comes back by itself after a crash
  for s in $(parts); do
    if [ "$(systemctl is-enabled "$s" 2>/dev/null || true)" = disabled ]; then systemctl enable --quiet "$s" || true; fi
    if [ "$s" != postgresql ] && [ "$(systemctl show -p Restart --value "$s")" = no ]; then
      mkdir -p "/etc/systemd/system/$s.service.d"; printf '[Service]\nRestart=on-failure\nRestartSec=3\n' > "/etc/systemd/system/$s.service.d/restart.conf"
      chmod 755 "/etc/systemd/system/$s.service.d"; chmod 644 "/etc/systemd/system/$s.service.d/restart.conf"
    fi
  done
  systemctl daemon-reload
  systemctl enable --quiet --now 8ballers-backup.timer
  say 'Making the first backup. This can take a minute or two...'
  if systemctl start 8ballers-backup.service; then say 'BACKUP OK'; else say 'BACKUP PROBLEM (the website itself is not affected)'; fi
  show
  say ''; say "Next backup: $(systemctl show -p NextElapseUSecRealtime --value 8ballers-backup.timer)"
  say ''; say 'Is everything set to stay online?'
  for s in $(parts); do
    say "  $s: $(systemctl is-active "$s" || true) | after a reboot: $(systemctl is-enabled "$s" 2>/dev/null || true) | after a crash: $(if [ "$s" = postgresql ]; then echo 'looks after itself'; else systemctl show -p Restart --value "$s"; fi)"
  done
}

root() { if [ "$(id -u)" != 0 ]; then say 'Please run this as root.'; exit 1; fi; }
case "${1:-}" in
  install) root; install_it ;;
  run) root; run ;;
  status) root; show ;;
  restore) root; restore "${2:-}" ;;
  *) sed -n '2,7p' "$0" | sed 's/^# \{0,3\}//' ;;
esac
