---
titel: TFTP
kurz: The simplest file transfer over UDP 69: blocks of 512 bytes, each acknowledged. Routers and switches use it to back up their configuration to a server.
stichworte: [TFTP, configuration backup, copy running-config, startup config, block, ACK, WRQ, RRQ, port 69]
---
## Why

If a router dies, its configuration is gone, unless it also exists elsewhere. Routers and switches can copy their configuration to a server via **TFTP** and fetch it back from there. TFTP is so simple that it is even built into the boot programs of devices (e.g. to load a new operating system).

## Sequence

1. The client sends a **write request (WRQ)** or **read request (RRQ)** with the file name to UDP 69.
2. The server answers from a **new port** (transfer ID). The rest of the transfer runs between these two ports.
3. The data travels in **blocks of 512 bytes**. Each block carries a number and is acknowledged with **ACK** and the same number. Only then does the next one follow.
4. A block with **fewer than 512 bytes** is the last.

If the acknowledgement does not come, the sender resends the block after one second. That is how UDP suffices, although it repeats nothing itself.

```text
Router → Server   WRQ  "Router-confg" octet     (port 69)
Server → Router   ACK  0                        (new port)
Router → Server   DATA 1  (512 bytes)
Server → Router   ACK  1
Router → Server   DATA 2  (137 bytes)  ← last block
Server → Router   ACK  2
```

## In leyoNET

- **Server:** computer → Advanced … → Services → TFTP. The files stay in the project and can be viewed, downloaded and deleted.
- **Back up** (command line in the simulation): `copy running-config tftp://192.168.10.30/Router-confg`
- **Restore:** `copy tftp://192.168.10.30/Router-confg running-config` runs the lines and adds to the running configuration; `… startup-config` stores it as the saved configuration.
- Packet list: filter `tftp`.

> TFTP has no login and no encryption. Anyone who reaches the server can read configurations with passwords or put wrong ones there. So run the server only in the management network, or use SCP/SFTP.
