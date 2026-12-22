---
titel: API configuration (NETCONF/RESTCONF)
kurz: A router/firewall can be configured over an API instead of the command line – model-based (the same YANG model as telemetry, RFC 7950), machine-readable, meant for automation.
reihenfolge: 78.95
schicht: 7 (Application)
hilfe: [netconf]
demos: [netconf]
uebungen: [netconf-api]
normen: [RFC 6241, RFC 6242, RFC 8040, RFC 7950]
protokolle: [NETCONF; RESTCONF]
verwandt: [telemetrie, snmp, ssh]
stichworte: [NETCONF, RESTCONF, YANG, OpenConfig, API, get-config, edit-config, automation, model path, 830, 443]
---
## Why

Networks today are no longer configured only by hand – device by device, logged in over [[ssh]], command by command. **Automation** needs an **API**: a program reads and sets the configuration through a fixed, **machine-readable data model**.

leyoNET shows this in simplified form with **NETCONF** and **RESTCONF**. Both use the same **YANG model** (RFC 7950) as [[telemetrie]] – there you read the **state**, here you write the **configuration**.

## Two ways, one idea

| | NETCONF | RESTCONF |
|---|---|---|
| Standard | RFC 6241 / 6242 | RFC 8040 |
| Transport | SSH, port 830 | HTTPS, port 443 |
| Style | own protocol | HTTP verbs (GET/PUT on `/restconf/data`) |

## Two operations

- **get-config** reads the configuration as **model paths**:

```
/system/config/hostname
/interfaces/interface[name=eth0]/config/description
/interfaces/interface[name=eth0]/config/enabled
```

- **edit-config** sets a **writable leaf** (here: hostname, interface description, interface up/down).

## Set up and use

1. On the router/firewall, in the **Operations** tab → **API configuration**, enable NETCONF or RESTCONF. You can view the writable data model there.
2. A **user** is needed to log in (CLI/access tab), as with SSH.
3. From a computer's console:

```
netconf 192.168.10.1 admin:secret get-config
netconf 192.168.10.1 admin:secret edit-config /system/config/hostname Kern-R1
restconf 192.168.10.1 admin:secret get-config
```

The change takes effect like any other and appears in the **design**.

## Command line or API?

| | Command line (SSH) | API (NETCONF/RESTCONF) |
|---|---|---|
| For whom | humans | programs/automation |
| Form | free, differs per vendor | fixed data model (YANG) |
| Reply | text to read | model paths, machine-readable |

## Simplification

NETCONF is obfuscated like [[ssh]], RESTCONF goes over TLS (only ciphertext in the capture). Short messages instead of XML/JSON-RPC; only three clearly defined leaves are writable. Only routers and firewalls offer the services, and only with a valid login. Related: [[telemetrie]] (reading state, push) and [[snmp]] (pull).
