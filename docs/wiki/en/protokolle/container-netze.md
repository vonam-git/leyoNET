---
titel: Container networks
kurz: A server runs containers on an internal bridge network; their services are reachable from outside through published ports (DNAT), and outward they share the host address (NAT).
stichworte: [container, Docker, bridge, docker0, port publishing, publish, NAT, masquerade, microservice, host]
---
## Why

A **container** is a lightweight, isolated application. Several containers run on the same server and share an internal network – the basic pattern of Docker & co. leyoNET models this in a **simplified** way so you understand the networking behind it.

## Bridge network

The host sets up an **internal network** (bridge), e.g. `172.17.0.0/16`, with a bridge address as the gateway (`172.17.0.1`). Each container gets its own address in it (`172.17.0.2`, `.3` …). This network is **private**: the container addresses are not reachable from outside.

## Outward: NAT (masquerade)

When a container wants to reach the outside, the host translates the source address to **its own** – like a small router with [[nat|PAT]]. Only the host address appears outward.

## Inward: port publishing

To make a service in a container reachable, you **publish** a port: «host address:host port» is forwarded to «container:container port» ([[nat|DNAT]]).

> Host port **8080** → container **web1**, port **80**. Then `http://<host>:8080/` opens web1's page.

Several containers publish different host ports (8080, 8081 …) – so several web services run behind one host address.

## In leyoNET

Server → «Advanced …» tab → Services → «Containers». Enable the container host, choose the bridge network, add containers (name, address, web page) and publish ports. The «Container networks» demo shows a PC opening a container's page via `http://<host>:8080/`.
