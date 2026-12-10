# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
# /etc/profile.d/kw-cloud-autostart.sh (the Debian and Alpine images, the
# same file in each): when the user chose at the first login that
# y4y0-cloud starts automatically (cloud-firstlaunch records it in
# /var/lib/kw/y4y0-cloud-autostart.done, else the user's
# ~/.local/state/kw/), start it in the background once per boot through
# /usr/lib/kw/cloud-launch. Every interactive shell reads this (login
# shells from /etc/profile, others through /usr/lib/kw/shrc); the boot
# check there keeps it to one start. It never fails the shell.

# unkernel: y4y0-cloud auto-start at login, if chosen.
case $- in *i*)
_kwc_dir=${KW_CLOUD_STATE_DIR:-/var/lib/kw}
_kwc_choice=
[ -r "$_kwc_dir/y4y0-cloud-autostart.done" ] && IFS= read -r _kwc_choice < "$_kwc_dir/y4y0-cloud-autostart.done"
if [ -z "$_kwc_choice" ] && [ -n "${HOME:-}" ] && [ -r "$HOME/.local/state/kw/y4y0-cloud-autostart.done" ]; then
	IFS= read -r _kwc_choice < "$HOME/.local/state/kw/y4y0-cloud-autostart.done"
fi
if [ "$_kwc_choice" = yes ] && [ -x /usr/lib/kw/cloud-launch ]; then
	/usr/lib/kw/cloud-launch --boot </dev/null >/dev/null 2>&1
fi
unset _kwc_dir _kwc_choice
;; esac
