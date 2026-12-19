#!/bin/sh
# Runs the Ansible playbook from a throwaway control container, so Ansible does not
# have to be installed on the host (works on Windows Docker Desktop and on EC2).
# Usage (from the repo root, with the compose stack running):  sh ansible/run-in-docker.sh
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$(pwd)/ansible:/ansible" -w /ansible \
  docker:cli sh -c "apk add -q --no-cache ansible >/dev/null && ansible-playbook -i inventory.ini install_monitoring.yml"
