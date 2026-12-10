# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
# First launch: offer y4y0-cloud (the snapshot sync to the y4y0 Cloud
# service) once, at the first interactive login. /usr/lib/kw/cloud-firstlaunch
# asks and records the answer in /var/lib/kw/y4y0-cloud-firstlaunch.done, so
# after that (and the start-up questions it may still owe) this is a silent
# no-op in every later shell (login shells from /etc/profile, other
# interactive shells through /usr/lib/kw/shrc).

case $- in *i*)
[ -t 0 ] && [ -x /usr/lib/kw/cloud-firstlaunch ] && /usr/lib/kw/cloud-firstlaunch
;; esac
