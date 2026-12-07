---
titel: Backup
kurz: Keep data in a second place and restore it in an emergency: backup job, retention, restore and the 3-2-1 rule.
stichworte: [backup, restore, 3-2-1, retention, ransomware, backup server]
---
## Why

A disk fails, someone deletes the wrong file, ransomware locks the server: then only a **backup** helps. It keeps a copy of the data in a second place.

## Terms

| Term | Meaning |
|---|---|
| Backup job | what is backed up, where to and how often |
| Full backup | all data every time |
| Incremental | only what changed since the last backup |
| Retention | how many backups are kept; older ones are deleted |
| Restore | fetch a backup back |

## The 3-2-1 rule

- **3** copies of the data,
- on **2** different media,
- **1** of them off site (or offline).

A backup in the same network can be hit by the same attack as the original. And: a backup is only good once the **restore has been tested**.

## In leyoNET

- **Backup server:** computer → Advanced … → Services → Backup → “Backup server”.
- **Backup job:** on the server with data (DNS, web, mail, DHCP, load balancer, stored files): backup server, every how many minutes, how many backups are kept.
- The first backup runs 5 seconds after the start, then at the set interval. “Back up now” and “Restore” are in the same tab.
- The data travels over **TCP 873** with a simple text protocol (`BACKUP name length` and content, answer `OK`; `RESTORE name`, answer `DATA length` and content). Packet list: filter `tcp.port == 873`.
- The name of the backup contains the computer's time, see [[ntp]].

> Backups contain everything, including mailbox passwords. The backup server belongs in the management network, and real backups are encrypted.
