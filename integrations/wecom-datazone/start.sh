#!/bin/sh
set -eu

export PYTHONIOENCODING=utf-8
export PYTHONPATH=/usr/local/marketclaw-datazone
exec /usr/local/bin/python3 -u /usr/local/marketclaw-datazone/program.py
