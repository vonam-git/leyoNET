<script lang="ts">
  import { DEVICE_SPECS, isPowered, needsPoe, addressScope, floorsOf, parseIp, parseMask, type AddressScope, type Device } from '../../core';
  import { t } from '../../i18n';
  import { interfaceLabel, typeLabel } from '../labels';
  import { TAG_HEX } from '../tags';
  import { rackLabelsFit, rackSlots } from '../cableGeometry';
  import { duplicates } from '../state/duplicates.svelte';
    import { ui } from '../state/ui.svelte';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';
  import DeviceIcon from './DeviceIcon.svelte';

  let {
    device,
    onpointerdown,
    faded = false,
    racked = false,
  }: {
    device: Device;
    onpointerdown: (event: PointerEvent, device: Device) => void;
    faded?: boolean;
    /** Im Rack eingebaut: mit Frontplatte (1 Höheneinheit) dargestellt. */
    racked?: boolean;
  } = $props();

  /** Stockwerk-Kürzel, wenn mehrere Stockwerke existieren und alle angezeigt werden. */
  const floorLabel = $derived.by(() => {
    const floors = floorsOf(editor.topology);
    if (floors.length < 2 || ui.floor !== 'all') return '';
    return floors[device.floor ?? 0]?.name ?? '';
  });

  /** Name auf der Frontplatte: höchstens 15 Zeichen, sonst gekürzt (ganzer Name als Tooltip). */
  const rackName = $derived(device.name.length > 15 ? `${device.name.slice(0, 14)}…` : device.name);
  const slots = $derived(racked ? rackSlots(editor.topology, device.id) : []);
  /** Typ unter dem Etikett, kurz gehalten (Platz für die Port-Beschriftung rechts). */
  const rackType = $derived.by(() => {
    const text = typeLabel(device.type);
    return text.length > 16 ? `${text.slice(0, 15)}…` : text;
  });

  const selected = $derived(editor.isSelected('device', device.id));
  /** Gespeistes Gerät ohne Strom (kein PoE, Budget aufgebraucht): grau mit Blitz. */
  const unpowered = $derived(needsPoe(device) && !isPowered(editor.topology, device));
  const isSource = $derived(editor.cableSource === device.id);
  const isEndpoint = $derived(DEVICE_SPECS[device.type].role === 'endpoint');

  /** Endgeräte zeigen ihre Adresse direkt auf der Zeichenfläche; per DHCP bezogene erst in der Simulation. */
  const ip = $derived.by(() => {
    if (!isEndpoint) return '';
    const live = device.dhcp && editor.acting ? (simStore.tick, simStore.sim?.getDeviceState(device.id).address) : undefined;
    const address = device.dhcp ? live?.ip : device.interfaces[0]?.ip;
    const mask = device.dhcp ? live?.mask : device.interfaces[0]?.mask;
    if (!address) return device.dhcp ? t('canvas.dhcp') : '';
    const prefix = mask ? parseMask(mask) : null;
    return prefix === null ? address : `${address}/${prefix}`;
  });

  /** Mit «IP-Adressen anzeigen» (A): Adressen farbig nach Art, bei Routern alle Schnittstellen. */
  const badges = $derived(ui.has('tool.addressBadges') && ui.showAddresses);
  const scopeOf = (text: string): AddressScope | null => {
    const n = parseIp(text.split('/')[0] ?? '');
    return n === null ? null : addressScope(n);
  };
  type Line = { text: string; port?: string; scope: AddressScope | null; duplicate: boolean };
  const v4 = $derived(editor.ipMode !== 'ipv6');
  const v6 = $derived(editor.ipMode !== 'ipv4');

  /** IPv6 eines Endgeräts: feste Adresse, in der Simulation die bezogene; sonst «SLAAC/DHCPv6». */
  const ip6 = $derived.by(() => {
    if (!isEndpoint || !v6) return '';
    if (device.ipv6Auto) {
      const live = editor.acting ? (simStore.tick, simStore.sim?.getDeviceState(device.id).ipv6) : undefined;
      const learned = live?.addresses.find((a) => a.origin === 'slaac' || a.origin === 'dhcpv6');
      return learned ? `${learned.address}/${learned.prefix}` : t('canvas.ipv6Auto');
    }
    return device.interfaces[0]?.ipv6 ?? '';
  });

  const lines = $derived.by((): Line[] => {
    if (isEndpoint) {
      const out: Line[] = [];
      if (v4 && ip) out.push({ text: ip, scope: badges ? scopeOf(ip) : null, duplicate: duplicates.has(device.id, ip.split('/')[0]) });
      if (ip6) out.push({ text: ip6, scope: null, duplicate: false });
      return out;
    }
    if (!badges) return [];
    // Bei Routern dezent den Anschluss davor, z.B. «eth0: 192.168.1.1/24».
    const out: Line[] = v4
      ? device.interfaces
          .filter((i) => i.ip)
          .map((i) => {
            const prefix = i.mask ? parseMask(i.mask) : null;
            const text = prefix === null ? i.ip! : `${i.ip}/${prefix}`;
            return { text, port: interfaceLabel(device, i.index), scope: scopeOf(text), duplicate: duplicates.has(device.id, i.ip) };
          })
      : [];
    if (v6) for (const i of device.interfaces) if (i.ipv6) out.push({ text: i.ipv6, port: interfaceLabel(device, i.index), scope: null, duplicate: false });
    return out.slice(0, 6);
  });
  /** Doppelte Adressen: rotes Ausrufezeichen am Gerät, auch wenn die Adressen ausgeblendet sind. */
  const duplicated = $derived(duplicates.of(device.id));
  const dupMacs = $derived(duplicates.macsOf(device.id).map((i) => device.interfaces[i]?.mac ?? ''));
  const dupText = $derived(
    [duplicated.length ? t('canvas.duplicateIp', { ip: duplicated.join(', ') }) : '', dupMacs.length ? t('canvas.duplicateMac', { mac: [...new Set(dupMacs)].join(', ') }) : ''].filter(Boolean).join(' '),
  );

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    if (editor.tool === 'cable') editor.cableClick(device.id);
    else editor.select({ kind: 'device', id: device.id });
  }

</script>

<g
  data-hover="device:{device.id}"
  class="device role-{DEVICE_SPECS[device.type].role}"
  class:selected
  class:source={isSource}
  class:faded
  class:unpowered
  transform="translate({device.position.x} {device.position.y})"
  role="button"
  tabindex="0"
  aria-pressed={selected}
  aria-label={t('canvas.device', { name: device.name, type: typeLabel(device.type) })}
  onpointerdown={(e) => onpointerdown(e, device)}
  onfocus={(e) => editor.tool === 'select' && (e.currentTarget as Element).matches(':focus-visible') && !editor.isSelected('device', device.id) && editor.select({ kind: 'device', id: device.id })}
  {onkeydown}
>
  {#if racked}
    <rect class="plate" x="-86" y="-28" width="172" height="56" rx="3" />
    <circle class="screw" cx="-80" cy="-21" r="2" />
    <circle class="screw" cx="-80" cy="21" r="2" />
    <circle class="screw" cx="80" cy="-21" r="2" />
    <circle class="screw" cx="80" cy="21" r="2" />
  {/if}
  {#if racked}
    <!-- Im Rack: Symbol klein links, daneben Etikett mit dem Namen und darunter der Typ. -->
    <rect class="hit" x="-86" y="-28" width="172" height="56" rx="3" />
    <g transform="translate(-54 0) scale(0.62)"><DeviceIcon type={device.type} variant={device.variant} /></g>
    <rect class="tape" x="-32" y="-15" width={Math.min(rackName.length * 6.6 + 10, 104)} height="16" rx="2" />
    <text class="rack-label" x="-27" y="-3">{rackName}<title>{device.name}</title></text>
    <text class="rack-type" x="-31" y="14">{rackType}</text>
    {#if ui.showPortLabels && rackLabelsFit(slots.length)}
      {#each slots as slot (slot.iface)}
        <text class="rack-port" x="80" y={slot.y + 3}>{interfaceLabel(device, slot.iface, true)}</text>
      {/each}
    {/if}
  {:else}
    <rect class="hit" x="-36" y="-30" width="72" height="60" rx="10" />
    <DeviceIcon type={device.type} variant={device.variant} />
    <text class="label" y="44">{device.name}</text>
  {/if}
  {#each lines as line, i (i)}
    <text class="ip scope-{line.scope ?? 'none'}" class:duplicate={line.duplicate} y={59 + i * 13}>
      {#if line.port}<tspan class="port">{line.port}: </tspan>{/if}{line.text}{#if line.duplicate}<tspan class="dup-mark"> !</tspan>{/if}
      {#if line.duplicate}<title>{t('canvas.duplicateIp', { ip: line.text.split('/')[0] ?? '' })}</title>{:else if line.scope}<title>{t(`scope.${line.scope}.hint`)}</title>{/if}
    </text>
  {/each}
  {#if dupText}
    <g class="dup-badge" transform="translate(-30 -26)" role="img" aria-label={dupText}>
      <circle r="8" />
      <text y="4">!</text>
      <title>{dupText}</title>
    </g>
  {/if}
  {#if unpowered}
    <g class="power-badge" transform="translate(30 -24)" role="img" aria-label={t('canvas.noPower')}>
      <circle r="8" />
      <path d="M1 -6 L-4 1 H0 L-1 6 L4 -1 H0 Z" />
      <title>{t('canvas.noPower')}</title>
    </g>
  {/if}
  {#if device.color && !racked}
    <!-- Farbmarkierung: kleiner Viertelkreis in der unteren rechten Ecke, am Rahmen zugeschnitten (bleibt innerhalb). -->
    <clipPath id="mark-{device.id}"><rect x="-36" y="-30" width="72" height="60" rx="10" /></clipPath>
    <path class="tag-corner" clip-path="url(#mark-{device.id})" d="M 20 30 A 16 16 0 0 0 36 14 L 36 30 Z" fill={TAG_HEX[device.color]} role="img" aria-label={t('inspector.color')}>
      <title>{t(`color.${device.color}`)}</title>
    </path>
  {/if}
  {#if device.locked}
    <g class="lock-badge" transform="translate(-28 26)" role="img" aria-label={t('inspector.locked')}>
      <circle r="8" />
      <rect x="-3.5" y="-0.5" width="7" height="5.5" rx="1" />
      <path d="M-2 -0.5 V-2.5 a2 2 0 0 1 4 0 V-0.5" />
      <title>{t('inspector.locked')}</title>
    </g>
  {/if}
  {#if floorLabel}
    <g class="floor" transform="translate(30 -26)">
      <rect x="-2" y="-9" width={floorLabel.length * 6.5 + 8} height="15" rx="4" />
      <text x="2" y="2">{floorLabel}</text>
    </g>
  {/if}
</g>

<style>
  .device {
    cursor: pointer;
    outline: none;
  }
  .faded {
    opacity: 0.18;
  }
  .plate {
    fill: #2b3440;
    stroke: #475569;
    stroke-width: 1.5;
  }
  .screw {
    fill: #64748b;
  }
  /* Etikett wie vom Beschriftungsgerät: helles Band, dunkle Festbreitenschrift */
  .tape {
    fill: #f8fafc;
    pointer-events: none;
  }
  .rack-label {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    font-size: 11px;
    font-weight: 700;
    fill: #0f172a;
    user-select: none;
  }
  .rack-port {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    font-size: 8px;
    text-anchor: end;
    fill: #cbd5e1;
    user-select: none;
    pointer-events: none;
  }
  .rack-type {
    font-size: 9px;
    fill: #94a3b8;
    user-select: none;
    pointer-events: none;
  }
  .floor rect {
    fill: var(--surface-2);
    stroke: var(--border);
  }
  .floor text {
    font-size: 10px;
    fill: var(--muted);
    user-select: none;
  }
  .hit {
    fill: transparent;
    stroke: transparent;
    stroke-width: 2;
  }
  .device:hover .hit {
    fill: var(--hover);
  }
  .selected .hit {
    fill: var(--selected-soft);
    stroke: var(--accent);
  }
  .source .hit {
    stroke: var(--accent);
    stroke-dasharray: 5 4;
  }
  .device:focus-visible .hit {
    stroke: var(--focus);
    stroke-width: 3;
  }
  .ip {
    font-size: 11px;
    text-anchor: middle;
    fill: var(--muted);
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 4px;
    stroke-linejoin: round;
    user-select: none;
  }
  .ip .port {
    fill: var(--muted);
    font-weight: normal;
    opacity: 0.75;
  }
  .ip.duplicate {
    fill: var(--danger);
    font-weight: 700;
  }
  .dup-mark {
    fill: var(--danger);
    font-weight: 700;
  }
  .unpowered :global(.icon) {
    opacity: 0.45;
  }
  .power-badge circle {
    fill: var(--warn, #d08a00);
    stroke: var(--bg);
    stroke-width: 2;
  }
  .power-badge path {
    fill: #fff;
  }
  .dup-badge circle {
    fill: var(--danger);
    stroke: var(--bg);
    stroke-width: 2;
  }
  .dup-badge text {
    font-size: 12px;
    font-weight: 800;
    text-anchor: middle;
    fill: #fff;
    user-select: none;
  }
  .ip.scope-private {
    fill: #2563eb;
  }
  .ip.scope-public {
    fill: #16a34a;
    font-weight: 700;
  }
  .ip.scope-cgnat {
    fill: #d97706;
  }
  .tag-corner {
    stroke: var(--bg);
    stroke-width: 1.5;
    opacity: 0.95;
  }
  .lock-badge circle {
    fill: var(--muted);
    stroke: var(--bg);
    stroke-width: 2;
  }
  .lock-badge rect {
    fill: #fff;
  }
  .lock-badge path {
    fill: none;
    stroke: #fff;
    stroke-width: 1.3;
  }
  .label {
    font-size: 13px;
    font-weight: 600;
    text-anchor: middle;
    fill: var(--text);
    paint-order: stroke;
    stroke: var(--bg);
    stroke-width: 4px;
    stroke-linejoin: round;
    user-select: none;
  }
</style>
