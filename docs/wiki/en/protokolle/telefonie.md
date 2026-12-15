---
titel: Telephony over IP (SIP and RTP)
kurz: How an IP phone sets up a call (SIP, SDP), carries the voice (RTP with G.711) and how quality is measured (loss, delay, jitter).
---
## Two protocols, two jobs

A phone call over the data network needs two things: someone has to **set up** the call (who calls whom, where is the other phone, which codec?) and then the **voice** has to flow. There are two protocols for this:

| Job | Protocol | Transport |
|---|---|---|
| Register, call, hang up | SIP (RFC 3261) with SDP (RFC 8866) | UDP 5060, text like HTTP |
| Voice | RTP (RFC 3550) | UDP, here port 4000, one packet every 20 ms |

## Phone system

The phone system (in leyoNET a service on a server) is **registrar** and **proxy**. At startup each phone registers with `REGISTER`: “Number 201 can be reached at 192.168.1.21.” When someone calls 201, the phone system looks it up and forwards the request. Without a phone system a phone can also call an IP address directly.

## How a call works

```
Phone 201           Phone system           Phone 202
   │── INVITE (SDP) ───▶│── INVITE (SDP) ───▶│
   │◀── 180 Ringing ────│◀── 180 Ringing ────│   ringing
   │◀── 200 OK (SDP) ───│◀── 200 OK (SDP) ───│   answered
   │── ACK ────────────▶│── ACK ────────────▶│
   │◀═══════════ RTP (voice, both directions) ═════════════▶│
   │── BYE ────────────▶│── BYE ────────────▶│   hung up
   │◀── 200 OK ─────────│◀── 200 OK ─────────│
```

The INVITE and the 200 OK carry an **SDP** part: `c=IN IP4 192.168.1.21` (where the voice should go), `m=audio 4000 RTP/AVP 0 8 18` (port and the offered codecs as payload types, see below). The responses find their way back via the **Via** lines.

## Voice with RTP

G.711 (ITU-T) samples the voice 8000 times per second, one byte per sample: 64 kbit/s. Every 20 ms a packet with 160 bytes of voice is created. The RTP header (12 bytes) carries:

| Field | Meaning |
|---|---|
| Version, payload type | 2, type 0 = PCMU (G.711 µ-law, RFC 3551) |
| Sequence number | +1 per packet: the receiver detects loss and reordering |
| Timestamp | +160 per packet (samples): when it was spoken |
| SSRC | identifier of the source |

With all headers (RTP 12, UDP 8, IP 20, Ethernet 18 bytes) a call needs about **87 kbit/s per direction**, not 64.

## Codecs

| Codec | Payload type | Voice | Bytes per 20 ms | with RTP/UDP/IP | best MOS |
|---|---|---|---|---|---|
| G.711 µ-law (PCMU) | 0 | 64 kbit/s | 160 | 80 kbit/s | about 4.4 |
| G.711 A-law (PCMA) | 8 | 64 kbit/s | 160 | 80 kbit/s | about 4.4 |
| G.729 | 18 | 8 kbit/s | 20 | 24 kbit/s | about 4.1 |

The caller offers its codecs in the SDP (`m=audio 4000 RTP/AVP 0 8 18` with one `a=rtpmap` line each). The callee takes the first one from the offer that it supports and answers with only that one (offer/answer, RFC 3264). If there is none in common, it answers **488 Not Acceptable Here**.

With G.729 the headers make up two thirds of the packet. Even so, a call needs only a third of the bandwidth of G.711; in return it sounds a little worse and needs more processing power.

## Quality

| Measure | good | poor | Why |
|---|---|---|---|
| One-way delay | up to 150 ms (ITU-T G.114) | over 400 ms | people talk over each other |
| Loss | up to 1 % | over 5 % | syllables are missing |
| Jitter | up to 30 ms | over 60 ms | the phone's buffer runs empty or overflows |

**MOS** (mean opinion score) sums everything up in one score from 1 to 5, as test listeners would give it. The phone estimates it with the **E-model** (ITU-T G.107): it computes an R factor (at most 93.2), subtracts something for delay (including 20 ms packetisation, codec and jitter buffer) and for the codec with its loss (values from ITU-T G.113), and converts R into MOS. From 4.3 it is very good, from 3.6 most users are satisfied, below 3.1 many are not.

**Jitter** is the variation of the delay. RFC 3550 calculates it continuously: J = J + (|D| − J) / 16, where D is the difference in delay between two consecutive packets. After the call a phone shows all three values.

When a line is congested, voice suffers first: it waits behind large data packets. [[qos]] helps.

## SIP provider and NAT

At home there is no phone system: the phone registers directly with the **SIP provider** on the internet, using its landline number (up to 15 digits according to ITU-T E.164). Since the switch to all IP, every landline in Switzerland works like this. In between sits the home router with NAT, which causes two problems:

- **Signalling:** the phone writes its private address (192.168.1.100) into the SIP message. The provider therefore answers to the address and port the REGISTER really came from (`received` and `rport`, RFC 3581). Through this entry in the NAT table it can also reach the phone for an incoming call.
- **Voice:** the SDP also contains the private address. The provider replaces it with its own and forwards the RTP packets (**media relay**, like a session border controller). The target is always the address the other side sends from (symmetric RTP).

That way calls between two home networks work, even if both use the same private addresses.

**SIP ALG as a fault:** many routers have a “SIP application layer gateway” switched on. It replaces the private address in the SDP with the public one itself but opens no port for the voice. The provider no longer sees a private address, thinks the phone is directly reachable and sends the voice to a port the NAT does not know: it rings, people talk, but audio flows only one way. Fix: switch off the SIP ALG.

## SIP trunk

A company phone system does not register with the provider using one number but with an **account** for the whole number block (SIP trunk). Registration uses **Digest** (RFC 8760, based on RFC 7616):

1. The PBX sends REGISTER without credentials.
2. The provider answers `401 Unauthorized` with `WWW-Authenticate: Digest realm=…, nonce=…, algorithm=SHA-256`.
3. The PBX computes `H(H(user:realm:password):nonce:H(method:URI))` and sends the result in the `Authorization` header.
4. The provider computes the same with the stored password. If it matches, 200 OK follows, otherwise 403.

The password never crosses the wire, and because every nonce is valid only once, a captured hash is useless. **Direct dial (DDI):** the block 0441234 belongs to the company; outgoing calls show prefix + extension (0441234202), incoming calls have the prefix stripped and ring the extension. Unknown extensions go to the main number.

## Federation: coupling two systems

Two sites, each with its own phone system, can be joined **directly** over a SIP trunk – with no provider in between. For that each system is both at once for the other:

- **Trunk account** (`accounts`): so the far end may register (user, password, direct-dial block).
- **Trunk client** (`trunk`): so it can call out itself (address of the far end, user, password, own direct-dial prefix).

Both systems register with each other via Digest. A **dial plan** sends the foreign numbers to the trunk. With one dialling code per site (e.g. Bern 70, Zürich 80) you dial 80 + extension from Bern and 70 + extension from Zürich; the receiving system strips its own code (the direct-dial prefix) off the front and rings the extension. Each system reaches its own extensions directly, without the dial plan. The internal numbering plans stay the same, and yet everyone can call everyone. Exercise: «Telephony: connecting two sites».

## Voice VLAN

In offices the PC often sits behind the phone on the same switch port. So that voice still runs separately and with priority, the port gets a **voice VLAN**: the switch announces it via **LLDP-MED** (IEEE 802.1AB with ANSI/TIA-1057) in the “network policy” together with priority 5 and DSCP 46. The phone then sends with an 802.1Q tag in the voice VLAN and gets an address there via DHCP; the PC sends untagged and stays in the data VLAN. See also [[vlan]].

## Phone system features

A company phone system does more than connect calls. It decides where a call goes, in this order:

| Feature | What happens | SIP |
|---|---|---|
| **Hunt group** (e.g. 200 Reception) | All members ring at once; whoever answers first gets the call. Or one after another, each for the ring time. | INVITE to all, CANCEL to the others (487) |
| **Forward always** | Calls go straight to another target. | 181 Call Is Being Forwarded |
| **Forward when busy** | The phone is already in a call or has Do not disturb on. | 486 Busy Here, then the new target |
| **Forward on no answer** | After the ring time (e.g. 10 s) the call moves on. | CANCEL, then the new target |
| **Voicemail** (number e.g. 800) | Via a forward it records a message; dialled directly you listen to your own messages. | 200 OK from the phone system, NOTIFY message-summary (RFC 3842) |
| **Dial plan** | Numbers outside the phone system: outside (SIP trunk) or blocked. | 403 Forbidden or on to the trunk |

The **dial plan** uses patterns: digits, X for any one digit, a dot at the end for any number of further digits. The first matching rule applies, so `0900.` (block) comes before `0.` (outside). **Emergency numbers** (112, 117, 118, 144) need their own rule because they are dialled without a zero.

### Hold and transfer

- **Hold:** the phone sends a new INVITE in the same call (re-INVITE) with `a=sendonly` in the SDP (RFC 3264). The other side answers with `a=recvonly` and both stop sending voice. Resume: `a=sendrecv` again.
- **Blind transfer:** the phone sends `REFER` with `Refer-To: <sip:203@…>` (RFC 3515). The other side answers `202 Accepted`, reports progress with `NOTIFY` and then dials the new target itself. The transferring phone hangs up.

### Audio sample

**Extension passwords** (phone system): if the phone system has extension passwords, every phone registers with digest (SHA-256) and only registered extensions may place a call. This protects against toll fraud by a foreign device on the network. Failed attempts are logged (SIPFAIL).

The phone in leyoNET plays key tones (DTMF according to ITU-T Q.23), ringback and busy tones, and has an **audio sample**: a synthetic voice encoded with G.711 µ-law like in a real phone. Each 20 ms piece belongs to one RTP packet of the simulation. If the packet was lost or arrived more than 60 ms after the fastest one (the **jitter buffer** does not wait longer), the piece is missing. This lets you hear the difference between 0 % and 5 % loss.

## Encryption (TLS and SRTP)

SIP and RTP are plaintext by default: anyone capturing reads numbers, SDP addresses and could reassemble the voice. Two building blocks protect against this:

- **SIPS over TLS**: signalling runs in a TLS tunnel (port 5061). A capture shows only encrypted application data. TLS is point-to-point: the phone encrypts to the system, the system to the next phone – it reads and routes SIP in between itself.
- **SRTP** (RFC 3711): the voice is encrypted. The RTP header (sequence number, timestamp, SSRC) stays readable so the receiver can match packets; the payload and an HMAC-SHA1 tag are protected. The key is negotiated in the SDP (`a=crypto`, RFC 4568); the media format is then `RTP/SAVP`.

In leyoNET you enable both with a checkbox (phone: “Encrypted (TLS/SRTP)”, system: “Encrypted signalling”). Both ends must support it, otherwise the call is unencrypted. The packet list then shows **TLS** or **SRTP**, and the details only show ciphertext. The simulation still computes in plaintext internally (there are no real keys) – the point is to show what stays visible on the wire and what does not.

## Toll fraud (an attack to watch)

A phone system without extension passwords accepts any registration. A foreign device on the network can then pose as an extension and make calls at the company's expense – this is called **toll fraud**. leyoNET can demonstrate it: set a device to «Attacker (simulation only)» and choose the **toll fraud** attack. The attacker tries to register with the system as one of a few common extensions, using only weak default passwords.

- **Without extension passwords** the registration succeeds at once: the attacker is «in» and could set up calls.
- **With strong extension passwords** the system demands a digest login (401 with a nonce, SHA-256 as with the trunk). The guessed password does not match, the system answers with 403, and every failed attempt goes to the syslog as **SIPFAIL**. The attack comes to nothing and is clearly logged.

So the defence is the same as above: give extensions a strong password (the system's «Extensions» tab). Everything runs in the simulation only; no real packet is ever created.

## In leyoNET

- Phone: settings → Telephony: number and address of the phone system or SIP provider. In the simulation a double click opens the **phone** with a keypad: enter the number, call, hang up. On the command line: `call 202`, `call 192.168.1.22`, `hangup`.
- SIP provider: a server with a public address and the phone system enabled; behind NAT it relays the voice itself.
- Server: settings → Telephony → “Enable phone system”; in the simulation the registered numbers are listed there. Below: voicemail, ring time, hunt groups, forwarding and dial plan (with “Swiss template”), and in the simulation the voicemail messages.
- Phone: **Codecs** (all with G.711 first, all with G.729 first, or just one). After the call the phone shows codec, bandwidth per direction and MOS.
- Phone system: **call log (CDR)** with time, from, to, who answered, route (internal, outbound with the displayed number, inbound, voicemail), result, duration and codec; “Save as CSV”.
- Phone: “Answer automatically” (off = rings until you press “Answer”) and “Do not disturb”. On the phone: answer, decline, hold, transfer, sound, listen; the envelope icon shows new messages.
- Exercise series **Telephony** (its own tab in the exercise catalogue) and the check “Call reaches the right place”: who answers when a phone is away or busy.
- Packet list: filter `sip` or `rtp`; the bytes show the SIP text and the RTP header.
- Check “Phone call”, optionally under load and with a minimum MOS.
