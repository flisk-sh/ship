# Ship

Ship puts a GitHub repository online at a public link.

## Language

**Project**: One repository a person added, on one target. It keeps its link across deploys.
_Avoid_: service, app

**Deployment**: One attempt to put a project online.
_Avoid_: build, release

**Target**: Where a project runs: a pod, or the person's own Sevalla account.

**Pod**: A rented machine that runs one deployed app until it is stopped.
_Avoid_: box, server, sandbox

**Provider**: A company that rents pods, used with the person's own key.

**Free provider**: A provider with a free plan or free credit that asks for no card. It says nothing about what a paid account on it is billed.

**Static site**: A project that is only files. Ship serves it itself, with no pod.

**Long address**: `<repo>-<login>.app.flisk.si`, made by Ship for every project, with the login of the person who deploys. It never changes.

**Short address**: `<name>.flisk.sh`, with a name the project's owner asked for. Optional.
_Avoid_: alias, custom domain

**Request**: One person asking for one short name. It waits until an approver decides.

**Approver**: A person at Flisk who decides requests.
_Avoid_: admin

**Taken**: A short name somebody asked for, uses, or left less than 30 days ago.

**Reserved**: A short name nobody can pick, because it is Flisk's or looks like Flisk's.

**Trusted person**: Someone who may change `main`, and so what is deployed.

**Sleeping app**: An app ship stopped to save money. Opening its link starts it again. An app its owner stopped is not sleeping.
