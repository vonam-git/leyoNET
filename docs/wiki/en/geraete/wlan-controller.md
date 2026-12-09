---
titel: Wireless controller
kurz: Manages many access points centrally: WLANs with SSID, key and VLAN, AP groups, overview of access points and clients.
---
## What for

With two access points you still set SSID and password by hand. With thirty it becomes error-prone: one typo in a password and a whole floor has no Wi-Fi. A **wireless controller** keeps the wireless networks in one place. The access points run in the mode **Controller** (lightweight AP), join the controller and take over all WLANs from it. A password changed on the controller applies at once on all access points.

## Settings

| Tab | Content |
|---|---|
| Addresses | Management address and gateway; the access points must reach it |
| WLANs | Profiles with ID, name, SSID, WPA2 key, VLAN, band (2.4 GHz, 5 GHz or both), hidden SSID |
| Access points | AP groups (which WLANs a group broadcasts), assignment of the access points; during the simulation state, address and number of clients |
| Clients | During the simulation all associated devices with access point, SSID and VLAN |

## Place in the network

- The controller is connected to a switch and only needs an address. It does not forward client traffic.
- Every access point is connected to a port set as a **trunk**: the AP's management runs in the native VLAN, every SSID in its VLAN (local switching).
- The access point finds the controller by a fixed address, **DHCP option 43** in the pool of its network or a broadcast in its own network.
- If the controller fails, the access points keep broadcasting their WLANs; new settings only arrive after the next join.

How joining works is shown in [[capwap]]. The commands for the command line are in the F1 help under «Command line».
