---
titel: CAPWAP
kurz: How an access point finds its wireless controller, joins it and gets the WLANs from it.
---
## What for

CAPWAP (Control And Provisioning of Wireless Access Points) is the protocol between access point (in the standard **WTP**, wireless termination point) and wireless controller (**AC**, access controller). Over it the access point gets its whole wireless configuration and reports which clients are associated. The messages use UDP port 5246.

## Joining step by step

1. **Address:** The access point gets an address by DHCP (or has a fixed one). The DHCP ack carries **option 43** with the controller's address.
2. **Discovery:** The access point asks the controller (discovery request), which answers with its name (discovery response). Without a known address the AP asks by broadcast in its own network.
3. **Join:** The access point joins with its name and radio data; the controller assigns a session ID.
4. **Configuration status:** The access point sends its radio state, the controller confirms.
5. **Change state:** The access point reports «radio operational». From now on it is in state **Run**.
6. **WLAN configuration:** The controller sends every WLAN with «Add WLAN» (SSID, key, VLAN). Only now does the access point broadcast the SSID.
7. **Echo:** Every 30 seconds the access point checks that the controller is still there. If the answer is missing, it looks for it again and keeps its WLANs meanwhile.

When a client associates, the access point sends a **WTP event** with the station; so the controller knows who is associated where.

## Local switching and VLANs

Important in class: in leyoNET client traffic does not pass through the controller. Every access point puts the frames of an SSID with the **802.1Q tag** of its VLAN onto its cable port (Cisco calls this «FlexConnect» with local switching). The access point's switch port must therefore be a trunk carrying all VLANs of the SSIDs. If a VLAN is missing on the trunk, clients connect to the WLAN but get no address.

## Troubleshooting

| Observation | Common cause |
|---|---|
| No discovery in the packet list | Access point without power (PoE), without address or not in the mode «Controller» |
| Discovery without answer | Option 43 missing or wrong, controller unreachable (gateway, firewall) |
| Run, but no SSID | Controller without WLANs or AP in a group without WLANs |
| Client connected, no address | VLAN of the SSID missing on the trunk or without DHCP pool |
