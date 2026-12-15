---
titel: Telephony
kurz: Exercise series on a company phone system: hunt groups, forwarding and voicemail, dial plan, hold and transfer; SIP trunk with direct dial, SIP ALG as a fault, voice VLAN with LLDP-MED; codec and MOS on a narrow line. With measurements and an audio sample on the phone.
---
## What it is about

Since the switch to All IP, every line in Switzerland makes calls over the data network. Companies run a phone system for this: it connects the phones in the building, distributes calls to groups, forwards them, records messages and decides which numbers may go outside. This series builds such a system step by step, always in the same small company network: phone system 192.168.20.5 and four phones 201 to 204.

The theory is on the page [[telefonie]], the device on [[ip-telefon]].

## Stage A: phone system in the building

1. **Hunt group:** one number for reception, all at once or one after another.
2. **Forwarding and voicemail:** when busy, on no answer, always; record and listen to messages.
3. **Dial plan:** emergency numbers out, premium numbers and international blocked, the order of the rules.
4. **Hold and transfer:** watch the re-INVITE with `a=sendonly`, REFER and 202 in the packet log.

## Stage B: phone system on the network

1. **SIP trunk with direct dial:** the PBX registers with the provider. The provider first answers 401 with a nonce, and the PBX sends the digest hash (SHA-256, RFC 8760); the password never crosses the wire. Outgoing calls show the direct dial number (e.g. 0441234202); for incoming calls the PBX strips the prefix.
2. **One-way audio:** troubleshooting on the router. An enabled SIP ALG rewrites the private address in the SDP to the public one but opens no port for the voice. The provider thinks the phone is directly reachable and sends the voice into the void.
3. **Voice VLAN with LLDP-MED:** the switch announces the voice VLAN on the phone port (IEEE 802.1AB with LLDP-MED). The phone sends with an 802.1Q tag and priority 5 and gets a new address in VLAN 20; the PC on the same port stays in the data VLAN.

## Stage C: quality and security

1. **A codec for a narrow line:** a branch office is connected to headquarters at 64 kbit/s. G.711 needs 80 kbit/s per direction with headers and breaks down (MOS below 3). With G.729 (24 kbit/s) the call becomes clear. It also shows how offer/answer in the SDP decides the codec: “G.729 first” only helps on the phone's own calls.

## The exercise series

{{reihe telefonie}}

> In the leyoNET catalogue the **Telephony** tab shows these exercises.

## Teaching tips

- In the simulation the phone opens with a double-click. It plays key tones, ringback and busy tones; the “Sound” checkbox turns them off (e.g. in the classroom).
- The **audio sample** on the phone makes measurements audible: first a call without load, then with the exercise “Telephony with QoS” under load without QoS. Learners hear the dropouts and see loss, delay and jitter next to it.
- Turn off “Answer automatically”: the phone then rings, and the packet log shows how the phone system sends CANCEL after the ring time and forwards the call.
- The check “Call reaches the right place” also works in exams: it sets phones to “away” or “busy” for the check and looks at who answers. If no audio reaches the caller, it reports “one-way audio”.
- C1 suits a series of measurements: the same call with G.711 and with G.729, note MOS, loss and delay each time and compare with the audio sample. Afterwards the phone system's call log shows which codec each call used.
- B2 works well in pairs: one person makes the call, the other reads the SDP before and after the router in the capture. The demo “Voice VLAN with LLDP-MED” shows B3 as a guided tour.
