---
titel: File sharing (NAS, SMB and NFS)
kurz: A NAS or server shares folders on the network. Windows uses SMB (TCP 445), the Unix world NFS (TCP 2049); endpoints connect to a share and access the files.
stichworte: [NAS, network storage, file sharing, SMB, CIFS, Samba, NFS, share, mount, file server, TCP 445, TCP 2049, smb, nfs]
---
## Why

Keep files in one central place and use them from several devices: that is exactly what a **NAS** (network attached storage) or a **server with file sharing** does. Instead of carrying a file around on a USB stick, it sits on the network and is reachable for everyone authorised.

Two protocols are common:

| Protocol | Origin | Port | Standard |
|---|---|---|---|
| **SMB** (Server Message Block, formerly CIFS) | Windows world | TCP 445 | open Microsoft specification [MS-SMB2] (no RFC) |
| **NFS** (Network File System) | Unix/Linux world | TCP 2049 | RFC 8881 (NFSv4.1) |

Both achieve the same goal – share a folder on the network and connect to it – but in practice they differ in permissions, authentication and caching.

## In leyoNET

leyoNET models file sharing in a **simplified** way: **no real file contents** are stored or transferred – the file names in a share are just for illustration. The **connection setup is real** and visible in the capture.

**Offer** (on a **NAS** or **server**, tab **Services → File sharing**):

- Enable **SMB** and/or **NFS**.
- Create one or more **shares** (a name, plus a few example files). A share can be «read only».

**Access** (on an endpoint, command line):

```
smb 192.168.10.20 projekte
nfs 192.168.10.20 projekte
```

The NAS replies with the list of files in the share. A **name** works instead of the address if [[dns]] is set up.

In the [[rahmen-und-pakete|packet list]] the messages appear as **SMB** or **NFS** (labelled by destination port 445 or 2049), carried over a normal [[tcp|TCP]] connection.

## NAS with several ports

A NAS has **1–4 ports**. Several ports can be

- **addressed separately** (each port its own IP, multihoming) or
- **bundled into a team** (one shared IP across several links, link aggregation per IEEE 802.1AX with LACP) – then the far end, a [[lacp|switch with a channel group]], needs a matching configuration.

The mode is set in the **General** tab of the NAS.

## Limits and context

The basic case is modelled: connect to a share and see its contents. Real file contents, user permissions, locks or encryption are not modelled. **SMB** is an open Microsoft protocol with no RFC of its own (the free implementation on Linux is called Samba); **NFS** is defined in RFC 8881.

Related: a [[server]] also offers [[dns]], [[http|web]] and [[e-mail|mail]]; the transport, like theirs, runs over [[tcp]].
