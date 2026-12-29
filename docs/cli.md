# Befehlszeile (CLI) für Router und Switches

Router, Firewalls, Switches, Layer-3-Switches, WLAN-Controller und Access Points lassen sich zusätzlich zu den Formularen über eine Befehlszeile konfigurieren. Die Syntax ist an **FRRouting (vtysh)** angelehnt, mit den aus dem Unterricht bekannten Modi. Es ist eine eigene, vereinfachte Nachbildung (siehe [Lizenzen](#lizenzen)).

## Zugang

| Weg | So geht's |
|---|---|
| Konsole | Doppelklick auf Router oder Switch, oder im Eigenschaftenfenster **Befehlszeile (CLI)**. Geht im Entwurf und in der Simulation. |
| SSH vom PC | In der Simulation den Desktop eines PCs öffnen, `ssh benutzer@adresse` eingeben, Passwort eintippen. Am Router vorher `username …` und `ip ssh` einrichten. Die Verbindung läuft über simuliertes TCP (Port 22) und erscheint verschlüsselt in der Paketliste. |

Änderungen in der Befehlszeile wirken sofort, auch während die Simulation läuft. Im Entwurf lassen sie sich mit **Rückgängig** zurücknehmen.

## Bedienung

- **Abkürzen**: Jedes Wort darf abgekürzt werden, solange es eindeutig ist: `conf t`, `int e0`, `sh ip ro`, `sh ip int br`, `ip add`, `no sh`, `wr`, `copy run start`. Anschlussnamen dürfen ein Leerzeichen haben (`int eth 0`, `int gi 0/1`, `int lo 0`), und auf Routern gelten auch die Cisco-Namen `g0`, `gi0/0`, `fa0/1`. `show interfaces` zeigt die Übersicht der Anschlüsse.
- **`?`** zeigt die möglichen nächsten Wörter mit Erklärung (`show ?`, `ip ?`).
- **Tab** ergänzt das angefangene Wort.
- **↑ / ↓** blättern durch frühere Befehle.
- **`do`** führt im Konfigurationsmodus Anzeigebefehle aus: `do show ip route`.
- Fehler zeigt ein `^` unter der Stelle, an der die Eingabe nicht passt.

## Modi

```
Router>                    enable
Router#                    configure terminal
Router(config)#            interface eth0          vlan 10          line vty               router ospf | rip | bgp 65001 | ospf6 | ripng
Router(config-if)#         Router(config-vlan)#    Router(config-line)#   Router(config-router)#
Switch(config)#            ip access-list extended NAME     ip access-list standard NAME (auch auf dem Router)
Switch(config-ext-nacl)#   Router(config-std-nacl)#
```

`exit` geht eine Stufe zurück, `end` direkt zu `Router#`, `disable` zurück zu `Router>`.

**Direkt wechseln (wie bei Cisco):** Ein Befehl des globalen Konfigurationsmodus funktioniert auch in jedem Untermodus. Er verlässt den Untermodus und wird global ausgeführt. So geht man von `vlan 10` direkt zu `vlan 20`, von `interface port1` direkt zu `interface port2` oder aus dem VLAN-Modus zu `interface port3`, ohne `exit`.

## Interface-Namen

| Gerät | Namen |
|---|---|
| Firewall | wie Router; in Firewall-Regeln nach `in` auch die Zone: `wan`, `lan`, `dmz`, `opt1` … |
| Router | `loopback0` … `loopback99` (auch `lo0`); `eth0`, `eth1` … (auch `e0`, `g0`, `gi0/0`, `fa0/1`, mit oder ohne Leerzeichen vor der Nummer); Subinterfaces `eth0.10` (VLAN 10); serielle Ports `serial0`, `serial1` … (auch `se0`, `s0/0/0`) |
| Switch | `port1`, `port2` … (wie auf der Frontplatte); auch `gi0/1` oder `fa0/1`. SFP-Einschübe für Glasfaser zählen separat: `sfp1`, `sfp2` … (auch `te0/1`) |
| Layer-3-Switch | wie Switch, dazu `vlan10` bzw. `interface vlan 10` |
| Switch (Verwaltung) | `interface vlan 1` (oder ein anderes VLAN) als Verwaltungsadresse |
| WLAN-Controller | `eth0` (Verwaltungsadresse), `eth1` … `eth3` (ohne Funktion in der Simulation) |
| Access Point | `port1` (Kabelbuchse); die Funkplätze haben keine Einstellungen |

## Befehle

### Anzeigen (`Router>` und `Router#`)

| Befehl | Zeigt |
|---|---|
| `show running-config` | aktuelle Konfiguration (nur `#`) |
| `show ipv6 route`, `show ipv6 neighbors`, `show ipv6 interface brief` | IPv6-Routingtabelle (O = OSPFv3, R = RIPng, A = automatisch), Nachbartabelle aus Neighbor Discovery, IPv6-Adressen je Anschluss (Router und Layer-3-Switch) |
| `show ipv6 ospf6 neighbor`, `show ipv6 ospf6 database`, `show ipv6 ripng` | OSPFv3-Nachbarn und -Datenbank, per RIPng gelernte Routen (Simulation) |
| `show ip route` | Routingtabelle (C = direkt verbunden, S = statisch, O = OSPF, R = RIP, B = BGP, A = automatisches Routing; in Klammern Distanz/Metrik) |
| `show ip protocols` | aktive Routingprotokolle mit Netzen |
| `show ip ospf neighbor` | OSPF-Nachbarn und ihr Zustand (Simulation) |
| `show ip ospf database` | OSPF-Datenbank (LSAs, Simulation) |
| `show ip rip` | per RIP gelernte Routen (Simulation) |
| `show ip bgp summary` | BGP-Nachbarn mit Zustand und Anzahl Präfixe (Simulation) |
| `show ip bgp` | BGP-Tabelle mit AS-Pfad (Simulation) |
| `show ip interface brief` | Interfaces mit Adresse und Status |
| `show interface brief` | Kurzübersicht der Anschlüsse |
| `show ip arp` | ARP-Tabelle (nur in der Simulation) |
| `show ip nat translations` | NAT-Tabelle (Router) |
| `show mac address-table` | MAC-Tabelle (Switch, Simulation) |
| `show vlan brief` | Angelegte VLANs mit ihren Ports; Ports in fehlenden VLANs als inaktiv (Switch) |
| `show vrf`, `show ip route vrf NAME` | VRFs mit ihren Interfaces, Routingtabelle einer VRF |
| `ping vrf NAME <Adresse>` | Ping über die Tabelle einer VRF (Simulation) |
| `show nve vni`, `show nve peers` | VXLAN-Segmente und andere VTEPs mit gelernten MAC-Adressen (Layer-3-Switch) |
| `show etherchannel summary` | Port-Channels mit Zustand der Ports: P gebündelt, s ausgestellt, D ohne Link (Switch) |
| `show interfaces trunk` | Trunks mit Native VLAN, erlaubten und aktiven VLANs (Switch) |
| `show interfaces status` | Ports mit Status und VLAN (Switch) |
| `show spanning-tree` | Variante (STP/RSTP), Root-Bridge, Port-Rollen und -Zustände (Switch) |
| `show vrrp`, `show vrrp brief` | VRRP-Gruppen mit Zustand, Priorität und Master (Router, Firewall, Layer-3-Switch) |
| `show power inline` | PoE-Budget, Verbrauch und gespeiste Geräte je Port (Switch mit PoE) |
| `show access-lists` (auch `show ip access-lists`) | Zugriffslisten mit Anschlüssen, Richtung und Treffern (Switch, Router) |
| `show firewall` | Firewall-Regeln mit Trefferzählern, blockierte Pakete, gemerkte Verbindungen (Router, Firewall) |
| `ping 192.168.1.10` | vier Echo-Anfragen vom Gerät aus (Simulation) |
| `ping 192.168.1.10 repeat 10`, `ping … source 10.0.0.1` | Anzahl (1–1000) bzw. eigene Absenderadresse (beides kombinierbar) |
| `traceroute 192.168.1.10`, `traceroute vrf NAME …` | Router auf dem Weg, mit steigender TTL (Simulation) |
| `show ip dhcp snooping`, `show port-security` | vertrauenswürdige Ports und verworfene DHCP-Nachrichten bzw. Port-Sicherheit mit Verletzungen (Switch) |
| `show logging` | Syslog-Server, an den das Gerät meldet |
| `copy running-config startup-config`, `write memory`, `write` | Konfiguration speichern: Die laufende Konfiguration (running-config) wird als startup-config abgelegt und mit dem Projekt gespeichert. Änderungen gelten in leyoNET sofort; der Kopf des CLI-Fensters zeigt «gespeichert» oder «nicht gespeichert». Prüfbaustein «Konfiguration gespeichert». |
| `show startup-config` | gespeicherte Konfiguration anzeigen |
| `copy running-config tftp://192.168.10.30/R1-confg` | laufende Konfiguration per TFTP auf einen Server kopieren (Simulation, Server mit Dienst TFTP) |
| `copy startup-config tftp://…` | gespeicherte Konfiguration auf den Server kopieren |
| `copy tftp://192.168.10.30/R1-confg running-config` | Datei holen und ausführen; ergänzt die laufende Konfiguration wie auf echten Geräten |
| `copy tftp://… startup-config`, `copy startup-config running-config` | Datei als gespeicherte Konfiguration ablegen bzw. die gespeicherte Konfiguration ausführen |
| `show clock` | Uhrzeit des Geräts, `*` = nicht per NTP gestellt |
| `show ntp status`, `show ntp associations` | Zustand der Uhr (Stratum, Abweichung, Laufzeit) bzw. Zeitserver mit Erreichbarkeit (Simulation) |
| `show snmp` | SNMP-Agent: Community, Standort, Trap-Ziel und Zähler |
| `show crypto session` | VPN-Tunnel mit Zustand, Paketen und SPIs (Router, Firewall) |
| `erase startup-config`, `write erase` | gespeicherte Konfiguration löschen |
| `reload` | warnt, wenn seit dem letzten Speichern etwas geändert wurde (ein echtes Gerät verlöre diese Änderungen); das Gerät läuft in leyoNET weiter |

### Allgemein (`(config)#`)

```
hostname R1
username admin password Geheim123
enable secret Klasse!
banner motd Nur fuer berechtigte Personen
ip ssh                         ! SSH-Server ein (oder: line vty → transport input ssh)
line vty 0 4
 transport input ssh
 login local
```

### Betrieb: Uhrzeit, Überwachung (Router, Switch mit Verwaltungsadresse, Firewall, Layer-3-Switch)

```
ntp server 192.168.10.10                       ! Zeitserver (NTP, UDP 123)
snmp-server community schule ro                ! SNMP-Agent ein (nur Lesen)
snmp-server location Serverraum Rack 1
snmp-server contact informatik@schule.example
snmp-server host 192.168.10.20 version 2c schule   ! Traps an den Manager (UDP 162)
snmp-server enable traps
no snmp-server                                 ! Agent aus
```

### VPN (Router, Firewall)

```
crypto vpn Bern peer 203.0.113.2 local 192.168.1.0/24 remote 192.168.2.0/24 key Geheim123
crypto vpn "Standort Bern" peer …              ! Namen mit Leerzeichen in Anführungszeichen
no crypto vpn Bern
```

Auf der Gegenseite gespiegelt eintragen (local und remote vertauscht, derselbe Schlüssel). Dasselbe wie der Reiter «VPN».

### Router

```
interface eth0
 ip address 192.168.1.1/24     ! oder: ip address 192.168.1.1 255.255.255.0
 ip address dhcp               ! Adresse per DHCP beziehen (z.B. WAN am Provider); statt statischer Adresse
 description Uplink LAN
 ip helper-address 10.0.0.5    ! DHCP-Relay
 ip nat outside                ! NAT auf diesem Interface
 duplex auto|full|half         ! Duplex-Modus (Vorgabe auto); feste Seite gegen auto = Fehlanpassung
 shutdown / no shutdown
!
interface eth0.10              ! Router-on-a-Stick: Subinterface für VLAN 10
 encapsulation dot1q 10
 ip address 192.168.10.1/24
!
no interface eth0.10           ! Subinterface löschen
vrf definition KUNDE-A         ! VRF: eigene Routingtabelle (auch: ip vrf KUNDE-A)
interface eth2
 vrf forwarding KUNDE-A        ! Interface in die VRF (no vrf forwarding = global)
ip route vrf KUNDE-A 0.0.0.0/0 10.9.0.2
no vrf definition KUNDE-A
interface loopback0            ! Loopback (auch lo0), immer aktiv; auch auf Firewall und Layer-3-Switch
 ip address 10.255.0.1/32      ! höchste Loopback-Adresse = Router-ID; OSPF kündigt sie als /32 an
no interface loopback0
ip route 0.0.0.0/0 10.0.0.2
ip route 0.0.0.0/0 10.0.1.2 200   ! Reserve-Route: Distanz 200, gilt erst, wenn eth zu 10.0.0.2 ausfällt
ip route 172.16.0.0 255.255.0.0 eth1
no ip route 172.16.0.0/16
no ip route 0.0.0.0/0 10.0.1.2    ! genau diese (bei Reserve-Routen mit demselben Ziel)
logging host 192.168.1.50         ! Ereignisse per Syslog (RFC 5424, UDP 514) melden
ip route 10.4.0.0/24 10.0.12.2    ! zwei Routen gleicher Distanz, anderes Gateway:
ip route 10.4.0.0/24 10.0.13.3    ! beide aktiv (ECMP), Verteilung je Datenfluss
interface eth0
 vrrp 1 ip 192.168.1.1            ! VRRP-Gruppe 1 mit virtueller Gateway-Adresse (RFC 9568)
 vrrp 1 priority 110              ! 1–254, Standard 100; höchste = Master
 vrrp 1 track eth1 decrement 20   ! Uplink weg: Priorität −20, Backup übernimmt
 vrrp 1 accept-mode               ! Master antwortet auch auf Ping an die virtuelle Adresse
 no vrrp 1 preempt                ! stärkerer Router übernimmt nicht von einem laufenden Master
 no vrrp 1                        ! Gruppe löschen
```

Bei gleich guten Wegen (gleiches Ziel, gleiche Distanz und Metrik, statisch oder OSPF) nimmt der Router bis zu vier; jeder Datenfluss bleibt nach einem Hash über Adressen, Protokoll und Ports auf seinem Weg (RFC 2992). `show ip route` markiert alle aktiven Wege mit `>*`. VRRP gibt es auch auf Firewall und Layer-3-Switch (dort im `interface vlan`).

Die Routingtabelle zeigt bei jeder Route `[Distanz/Metrik]`. Gewählt wird nach RFC 1812: das genaueste Netz, dann die kleinere administrative Distanz, dann die kleinere Metrik. Statische Routen über einen Anschluss ohne Verbindung fallen weg; so springt eine Reserve-Route mit grösserer Distanz ein (Floating Static Route). Distanz 255 heisst «nie verwenden».

Zwei Interfaces desselben Routers (oder Layer-3-Switches) dürfen in derselben Routingtabelle nicht im selben Netz liegen. Wie auf echten Geräten lehnt leyoNET das ab: `% 192.168.1.0/24 overlaps with eth0 (192.168.1.1/24)`; im Formular erscheint eine Erklärung. Das gilt für Anschlüsse, Subinterfaces, SVIs und Loopbacks. In verschiedenen VRFs ist dasselbe Netz erlaubt; darum zuerst `vrf forwarding`, dann `ip address`.

### Serielle Leitungen (Router)

```
interface serial0              ! Port vorher im Formular auf «seriell» stellen
 encapsulation ppp             ! oder: encapsulation hdlc (Standard)
 ip address 10.0.0.1/30
```

Beide Enden brauchen dieselbe Kapselung, sonst bleibt die Leitung down.

### Statisches NAT (Router)

```
ip nat inside source static 192.168.0.80 203.0.113.5   ! 1:1-NAT; reines SNAT/DNAT nur im Formular (Reiter NAT)
no ip nat inside source static 192.168.0.80 203.0.113.5
```

### OSPF

```
router ospf
 router-id 1.1.1.1             ! optional, sonst höchste Adresse
 network 10.0.0.0/24 area 0    ! oder: network 10.0.0.0 0.0.0.255 area 0
 passive-interface eth0        ! keine Hellos ins LAN
 default-information originate
 redistribute static           ! connected | static | rip | bgp
!
interface eth1
 ip ospf cost 50               ! Standard 10
!
no router ospf
```

### RIP

```
router rip
 version 2
 network 192.168.1.0/24
 passive-interface eth0
 redistribute connected
```

### OSPFv3 und RIPng (IPv6, Schreibweise wie FRRouting)

```
interface eth0
 ipv6 address 2001:db8:1::1/64
 ipv6 nd managed-config-flag   ! Adressen per DHCPv6 statt SLAAC
 ipv6 nd ra dns server 2001:db8:1::53
 ipv6 ospf6 area 0             ! OSPFv3 auf diesem Anschluss
!
router ospf6
 ospf6 router-id 1.1.1.1       ! empfohlen, wenn der Router keine IPv4-Adresse hat
 interface eth1 area 0         ! gleichwertig zu «ipv6 ospf6 area 0» am Interface
 passive-interface eth0
 redistribute connected        ! connected | static | ripng
!
router ripng
 network eth1                  ! Anschluss statt Netz
 default-information originate
 redistribute ospf6
!
ipv6 route 2001:db8:99::/48 2001:db8:1::fe
```

### BGP

```
router bgp 65001
 bgp router-id 1.1.1.1
 neighbor 172.16.12.2 remote-as 65002
 network 10.1.0.0/16           ! oder: network 10.1.0.0 mask 255.255.0.0
 redistribute ospf
!
no router bgp
```

Ein Netz wird nur angekündigt, wenn es in der Routingtabelle steht.

### Switch

```
spanning-tree                  ! Spanning Tree ein
spanning-tree mode rstp        ! Rapid Spanning Tree (auch rapid-pvst); zurück mit «mode stp»
spanning-tree priority 4096
vlan 10                        ! VLAN anlegen
 name Verwaltung
vlan 20                        ! direkt zum nächsten VLAN
 name Schulung
vlan 30,40-42                  ! mehrere auf einmal anlegen
no vlan 42                     ! löschen (Ports darin werden inaktiv)
!
interface range port1-4
 switchport mode access
 switchport access vlan 10
!
interface port24
 switchport mode trunk
 switchport trunk allowed vlan 10,20      ! nur diese VLANs (add/remove/except/all/none)
 switchport trunk native vlan 99          ! VLAN ohne Tag
 description Uplink zum Router
!
interface port5
 power inline never            ! kein PoE an diesem Port (power inline auto = wieder erlauben)
!
interface range port7-8
 channel-group 1 mode active   ! Port-Channel mit LACP (passive; on = ohne LACP); no channel-group
interface port-channel 1       ! stellt alle Ports des Channels auf einmal ein
 switchport mode trunk
!
vlan 10
 vn-segment 10010              ! VXLAN: VLAN 10 über VNI 10010 (Layer-3-Switch)
interface nve1
 source-interface loopback0
 member vni 10010 peer-ip 10.255.0.2      ! anderer VTEP (Ingress Replication)
!
interface vlan 1               ! Verwaltungsadresse (Layer-2-Switch)
 ip address 192.168.1.2/24
ip default-gateway 192.168.1.1
```

**VLAN-Datenbank:** Ein Switch leitet nur angelegte VLANs weiter, auch auf Trunks. `switchport access vlan 30` legt ein fehlendes VLAN an und meldet `% Access VLAN does not exist. Creating vlan 30` (wie Cisco). Ein Switch, der ein VLAN nur über Trunks weitergibt, braucht `vlan 30` trotzdem. Dateien vor Version 1.2 haben keine Liste; dort gelten alle verwendeten VLANs als angelegt, bis man das erste VLAN anlegt oder löscht.

### DHCP-Snooping und Port-Sicherheit (Switch und Layer-3-Switch)

```
ip dhcp snooping                      ! nur vertrauenswürdige Ports dürfen als DHCP-Server antworten
interface fa0/1
 ip dhcp snooping trust               ! hier hängt der echte DHCP-Server (oder der Uplink dorthin)
interface fa0/2
 switchport port-security             ! höchstens 1 MAC-Adresse
 switchport port-security maximum 2  ! oder höchstens 2
 no switchport port-security
interface fa0/3
 spanning-tree bpduguard enable       ! Zugangsport stilllegen, wenn er ein BPDU empfängt
 no spanning-tree bpduguard enable
```

DHCP-Snooping folgt RFC 7513 (SAVI-DHCP): Offer, Ack und Nak von nicht vertrauenswürdigen Ports verwirft der Switch, Anfragen nur, wenn die Client-MAC im DHCP-Paket die Absender-MAC ist. Die Port-Sicherheit verwirft Rahmen weiterer Absender («restrict»). BPDU Guard legt einen Zugangsport still (err-disabled), sobald er ein STP-BPDU empfängt (untergeschobener Switch); Erholung: Port aus- und wieder einschalten. Verstösse erscheinen in der Konsole und mit `logging host` beim Syslog-Server (Switch mit Verwaltungsadresse).

### Zugriffslisten (Switch, Layer-3-Switch und Router)

Benannte, erweiterte ACLs wie bei Cisco. Zustandslos, erste passende Regel gilt, am Ende implizit `deny ip any any`; ARP, STP und IPv6 Neighbor Discovery gehen immer durch.

```
ip access-list extended GAESTE        ! anlegen oder bearbeiten
 remark nur DNS und Web               ! Kommentar (wird nicht gespeichert)
 permit udp any any eq 53
 permit tcp 192.168.10.0 0.0.0.255 host 192.168.10.80 eq 80
 deny icmp any any
 no 30                                ! Eintrag 30 löschen (Nummern 10, 20, 30 …)
!
no ip access-list extended GAESTE     ! Liste löschen (Zuweisungen bleiben, lassen dann alles durch)
interface port1
 ip access-group GAESTE in            ! eingehend am Port prüfen
 no ip access-group GAESTE in
interface vlan 10                     ! Layer-3-Switch: am VLAN-Interface
 ip access-group VLAN10-IN in         ! alles aus dem VLAN (auch an den Switch selbst, z.B. DHCP)
 ip access-group VLAN10-OUT out       ! alles, was ins VLAN geroutet wird
 no ip access-group                   ! beide entfernen
```

Auf dem **Router** hängen Listen an Anschlüssen und Subinterfaces, eingehend und ausgehend. `in` prüft auch Pakete an den Router selbst, `out` nur weitergeleitete (nach NAT). Dazu kommen Standard-Listen (nur Quelle) und nummerierte Listen wie bei Cisco:

```
ip access-list standard VERWALTUNG    ! Standard-Liste: nur die Quelle
 permit host 192.168.1.5
 deny 192.168.1.0 0.0.0.255
 permit any
access-list 10 permit 192.168.1.0 0.0.0.255           ! nummeriert, 1-99 und 1300-1999 Standard
access-list 101 deny tcp any host 192.168.2.80 eq 23  ! 100-199 und 2000-2699 erweitert
no access-list 10                     ! nummerierte Liste löschen
interface eth0
 ip access-group 101 in
interface eth0.20
 ip access-group VERWALTUNG out
```

| Teil | Möglichkeiten |
|---|---|
| Protokoll | `ip` (alle), `tcp`, `udp`, `icmp` |
| Adresse | `any`, `host 192.168.10.80`, `192.168.10.0 0.0.0.255` (Wildcard-Maske), `192.168.10.0/24`, IPv6 `host 2001:db8::1` oder `2001:db8:1::/64` |
| Port | `eq 80` (nur TCP/UDP, Zielport) |

### Firewall (Router und Firewall)

```
firewall default deny                          ! Standardregel: allow | deny
firewall rule allow tcp any 192.168.2.80 port 80 in eth0
firewall rule 1 deny icmp any any in dmz       ! Zahl zuerst: an dieser Stelle einfügen
no firewall rule 2                             ! Regel 2 löschen
no firewall stateful                           ! zustandslos (firewall stateful = wieder zustandsbehaftet)
no firewall                                    ! Firewall entfernen, alles geht durch
```

Eine Regel: `allow|deny <ip|tcp|udp|icmp> <Quelle> <Ziel> [port <n>] [in <Anschluss>]`. Adressen wie bei den ACLs (`any`, `host A`, Wildcard, Präfix oder einfach eine Adresse). Ohne `in` gilt die Regel für alle Eingänge. Auf einem Router ohne Firewall legt der erste Befehl eine an (Standard `allow`). Die Firewall als Gerät hat ab Werk `default deny` und je eine Regel «von innen erlaubt» für LAN, DMZ und OPT.

### DHCP-Pools (Router, Firewall, Layer-3-Switch)

```
ip dhcp excluded-address 192.168.10.1 192.168.10.9   ! nie vergeben
ip dhcp pool VLAN10
 network 192.168.10.0 255.255.255.0                  ! auch 192.168.10.0/24
 default-router 192.168.10.1
 dns-server 198.51.100.53
 lease 1 12                                          ! 1 Tag 12 Stunden (Standard 1 Tag)
!
no ip dhcp pool VLAN10
show ip dhcp pool
show ip dhcp binding                                 ! vergebene Adressen (Simulation)
!
ip dns forwarder 198.51.100.53                       ! Router als DNS-Weiterleiter (Proxy) zum Upstream-DNS
no ip dns forwarder
```

Ein **DNS-Weiterleiter** (`ip dns forwarder`) beantwortet DNS-Anfragen an die Router-Adresse, indem er sie an den Upstream weiterreicht. Zusammen mit einem Pool, der den Router selbst als `dns-server` verteilt, dient der Router den Clients so als DNS-Server (wie ein Heim-Router).

Der Pool, in dessen Netz das Interface liegt, an dem die Anfrage ankommt, vergibt die Adresse; über ein Relay entscheidet die GIADDR. Steht am Interface ein Relay («ip helper-address»), geht die Anfrage an den Server, nicht an den Pool. Eigene Interface-Adressen vergibt ein Pool nie.

DHCP-Option 43 (Adresse des WLAN-Controllers für Access Points) im Pool:

```
ip dhcp pool AP
 network 10.0.1.0 255.255.255.0
 option 43 ip 10.0.1.5        ! oder im Cisco-Format: option 43 hex f1040a000105
no option 43
```

### WLAN-Controller

Syntax angelehnt an Cisco-Controller, vereinfacht. Ein WLAN ist ein Profil mit ID (1–16), Profilname und SSID.

```
WLC(config)#             wlan 1 BUERO Büro            ap group Lager
WLC(config-wlan)#        WLC(config-apgroup)#
```

```
interface eth0
 ip address 10.0.1.5 255.255.255.0       ! Verwaltungsadresse
ip default-gateway 10.0.1.1
wlan 1 BUERO Büro                        ! ID, Profilname, SSID (darf Leerzeichen haben)
 security wpa2 psk geheim123             ! auch: security wpa psk set-key ascii 0 …
 vlan 10                                 ! VLAN der Clients (lokales Switching am AP)
 band both                               ! 2.4 | 5 | both (auch radio dot11bg | dot11a | all)
 no broadcast-ssid                       ! versteckte SSID
 no shutdown
no wlan 2
ap group Lager                           ! ohne Gruppe strahlen APs alle WLANs aus («default»)
 wlan BUERO                              ! Profilname oder ID
 no wlan BUERO
ap name AP1 group Lager                  ! Zuordnung nach AP-Namen
no ap name AP1 group                     ! zurück zu «default»
no ap group Lager
```

| Befehl | Zeigt |
|---|---|
| `show wlan summary` | WLANs mit SSID, VLAN, Band, Sicherheit |
| `show ap summary` | beigetretene Access Points mit Adresse, Zustand (Join, Run, Down), Gruppe, Funkband, Clients (Simulation) |
| `show client summary` | WLAN-Clients mit Access Point, SSID und VLAN (Simulation) |
| `show ap group` | AP-Gruppen, ihre WLANs und die Zuordnungen |

### Access Point (CAPWAP)

Wie bei echten Lightweight-APs im privilegierten Modus (`AP1#`); in gespeicherten Konfigurationen auch im Konfigurationsmodus.

```
capwap ap lightweight                          ! vom Controller verwalten lassen (leyoNET)
capwap ap autonomous                           ! eigenständig mit eigener SSID
capwap ap controller ip address 10.0.1.5       ! Controller fest (sonst DHCP-Option 43 oder Broadcast)
clear capwap ap controller ip address
capwap ap ip address 10.0.1.21 255.255.255.0   ! feste Verwaltungsadresse (sonst DHCP)
capwap ap ip default-gateway 10.0.1.1
clear capwap ap ip address
show capwap client                             ! Zustand, Controller, WLANs, Clients
```

### Layer-3-Switch

```
ip routing                     ! Routing zwischen VLANs (Standard: ein)
interface vlan 10
 ip address 10.10.0.1/24
 ip helper-address 10.99.0.10
!
no interface vlan 10
ip route 0.0.0.0/0 10.99.0.254
interface vlan 20
 ipv6 address 2001:db8:20::1/64  ! IPv6 auf dem VLAN-Interface (Router Advertisements ins VLAN)
 ipv6 ospf6 area 0
```

## Lizenzen

Die Befehlszeile ist eine eigene Implementierung für den Unterricht. Sie enthält keinen Code und keine Texte aus FRRouting oder anderen Netzwerkbetriebssystemen. FRRouting ist ein eigenständiges Projekt unter GPL-2.0 und steht in keiner Verbindung zu diesem Simulator; der Name wird nur genannt, um die Herkunft der Syntax zu beschreiben. Befehlsnamen wie `show ip route` sind in der Netzwerktechnik allgemein üblich.
