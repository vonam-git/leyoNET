<script lang="ts">
  import ResizeGrip from './ResizeGrip.svelte';
  import { DEVICE_SPECS, canInstall, canLog, canLldp, canManage, canVrrp, configSaved, hasCli, runningConfig, setStartupConfig, canQos, canBePowered, canSupplyPoe, needsPoe, canAccessList, canAutoRoute, canFirewall, canVrf, canVpnClient, routingModeOf, canHostServices, canUseWifi, canBluetooth, canBle, getDevice, hasRoutingTable, isRouterLike, isRouterType, isSwitchType } from '../../core';
  import { t } from '../../i18n';
  import { typeLabel } from '../labels';
  import { dialogs, type DeviceWindowState } from '../state/dialogs.svelte';
  import { editor } from '../state/editor.svelte';
  import { openDesktop } from '../state/desktop.svelte';
  import { ui } from '../state/ui.svelte';
  import CpeConfig from './CpeConfig.svelte';
  import DeviceBasics from './DeviceBasics.svelte';
  import PhysicalProtection from './PhysicalProtection.svelte';
  import Dot1xSupplicant from './Dot1xSupplicant.svelte';
  import DirectoryClientForm from './DirectoryClientForm.svelte';
  import MonitoringDashboard from './MonitoringDashboard.svelte';
  import Dot1xSwitchConfig from './Dot1xSwitchConfig.svelte';
  import DhcpServerForm from './DhcpServerForm.svelte';
  import DhcpPoolConfig from './DhcpPoolConfig.svelte';
  import FirewallConfig from './FirewallConfig.svelte';
  import AclConfig from './AclConfig.svelte';
  import VrfConfig from './VrfConfig.svelte';
  import VxlanConfig from './VxlanConfig.svelte';
  import DeviceIcon from './DeviceIcon.svelte';
  import GroupConfig from './GroupConfig.svelte';
  import HostConfigForm from './HostConfigForm.svelte';
  import Ipv6Interfaces from './Ipv6Interfaces.svelte';
  import Host6Form from './Host6Form.svelte';
  import HostPanel from './HostPanel.svelte';
  import Icon from './Icon.svelte';
  import MailAccountForm from './MailAccountForm.svelte';
  import ModemConfig from './ModemConfig.svelte';
  import NasConfig from './NasConfig.svelte';
  import NetDevicePanel from './NetDevicePanel.svelte';
  import PortPanel from './PortPanel.svelte';
  import PortTable from './PortTable.svelte';
  import PoeConfig from './PoeConfig.svelte';
  import QosConfig from './QosConfig.svelte';
  import VoipConfig from './VoipConfig.svelte';
  import RouterConfig from './RouterConfig.svelte';
  import RoutingEditor from './RoutingEditor.svelte';
  import SdwanEditor from './SdwanEditor.svelte';
  import Routing6Editor from './Routing6Editor.svelte';
  import RoutingModeForm from './RoutingModeForm.svelte';
  import RoutingProtocols from './RoutingProtocols.svelte';
  import Services from './Services.svelte';
  import SviConfig from './SviConfig.svelte';
  import SwitchConfig from './SwitchConfig.svelte';
  import L2SecurityConfig from './L2SecurityConfig.svelte';
  import SyslogConfig from './SyslogConfig.svelte';
  import OperationsConfig from './OperationsConfig.svelte';
  import WifiClientForm from './WifiClientForm.svelte';
  import BluetoothForm from './BluetoothForm.svelte';
  import BleForm from './BleForm.svelte';
  import VpnConfig from './VpnConfig.svelte';
  import RemoteVpnConfig from './RemoteVpnConfig.svelte';
  import VpnClientConfig from './VpnClientConfig.svelte';
  import WgServerConfig from './WgServerConfig.svelte';
  import WgClientConfig from './WgClientConfig.svelte';
  import VrrpConfig from './VrrpConfig.svelte';
  import WlanConfig from './WlanConfig.svelte';
  import WlcConfig from './WlcConfig.svelte';

  /**
   * Fenster mit den erweiterten Einstellungen eines Geräts: alle Parameter
   * nach Reitern geordnet. Nicht modal: Mehrere Fenster können offen sein, die
   * Zeichenfläche bleibt bedienbar. Am Kopf verschieben, unten rechts in der
   * Grösse ändern. Mit ◀ ▶ (oder Bild↑/Bild↓, Alt+←/→) zum vorherigen bzw.
   * nächsten Gerät; der gewählte Reiter bleibt, wenn es ihn dort gibt.
   */
  let { win }: { win: DeviceWindowState } = $props();
  let dialog: HTMLElement;
  const uid = $derived(`dw${win.key}`);

  const device = $derived(getDevice(editor.topology, win.id));
  /** Gerätefenster und Oszilloskop-Fenster teilen eine Stapelordnung (gemeinsamer z-Zähler). */
  const stacked = $derived([...dialogs.deviceWindows, ...dialogs.scopeWindows]);
  const front = $derived(stacked.every((w) => w.z <= win.z));
  /** Stapelreihenfolge 0…n (statt der fortlaufenden Zahl), damit Führung und Meldungen darüber bleiben. */
  const rank = $derived(stacked.filter((w) => w.z < win.z).length);

  /** Geräte in der Reihenfolge für ◀ ▶: auf dem angezeigten Stockwerk, nach Namen sortiert. */
  const order = $derived(
    editor.topology.devices
      .filter((d) => ui.floor === 'all' || (d.floor ?? 0) === ui.floor || d.id === device?.id)
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
  );
  const position = $derived(device ? order.findIndex((d) => d.id === device.id) : -1);

  type TabId = 'general' | 'addresses' | 'ports' | 'routing' | 'nat' | 'relay' | 'dhcp' | 'switching' | 'wlan' | 'bluetooth' | 'ble' | 'mail' | 'services' | 'modem' | 'group' | 'state' | 'firewall' | 'acl' | 'vrf' | 'vpn' | 'poe' | 'qos' | 'voip' | 'security' | 'redundancy' | 'operations' | 'monitoring' | 'wlans' | 'aps' | 'clients';

  const tabs = $derived.by((): TabId[] => {
    if (!device) return [];
    const d = device;
    const role = DEVICE_SPECS[d.type].role;
    const list: TabId[] = ['general'];
    if (editor.acting) list.push('state');
    if (role === 'endpoint' && d.type !== 'clientgroup') list.push('addresses');
    if (d.type === 'clientgroup') list.push('group');
    if (isRouterType(d.type) || d.type === 'l3switch' || d.type === 'cpe' || (d.type === 'switch' && ui.has('net.vlan'))) list.push('addresses');
    list.push('ports');
    if (hasRoutingTable(d.type) && role !== 'endpoint') list.push('routing');
    if (d.type === 'cpe') list.push('dhcp');
    if (((isRouterLike(d.type) || d.type === 'cpe') && ui.has('net.nat')) || (d.type === 'internet' && ui.has('net.cgnat'))) list.push('nat');
    if ((isRouterLike(d.type) || d.type === 'l3switch') && (ui.has('net.dhcpRelay') || ui.has('service.dhcp'))) list.push('relay');
    if (canFirewall(d.type) && (ui.has('net.firewall') || d.type === 'firewall')) list.push('firewall');
    if (canAccessList(d.type) && ui.has('net.acl')) list.push('acl');
    if (canVrf(d.type) && ui.has('net.vrf')) list.push('vrf');
    if ((isRouterLike(d.type) || canVpnClient(d.type)) && ui.has('net.vpn')) list.push('vpn');
    if (canVrrp(d.type) && (ui.has('net.vrrp') || d.vrrp?.length)) list.push('redundancy');
    if (isSwitchType(d.type)) list.push('switching');
    // Port-Schutz am Switch und Syslog an Netzgeräten.
    const l2 = isSwitchType(d.type) && d.type !== 'accesspoint' && (ui.has('net.l2security') || d.dhcpSnooping || d.interfaces.some((i) => i.portSecurity));
    const dot1x = isSwitchType(d.type) && d.type !== 'accesspoint' && (ui.has('net.dot1x') || d.radius || d.interfaces.some((i) => i.dot1x));
    const logs = role !== 'endpoint' && canLog(d.type) && (ui.has('net.syslog') || !!d.syslog);
    if (l2 || dot1x || logs) list.push('security');
    const opsManage = canManage(d.type) && (ui.has('net.ntp') || ui.has('net.snmp') || ui.has('net.flow') || ui.has('net.metrics') || ui.has('net.lldp') || ui.has('net.span') || ui.has('net.sla') || ui.has('net.telemetry') || ui.has('net.netconf') || d.ntp || d.snmp || d.flowExport || d.metricsServer || d.lldp || d.monitors?.length || d.slaProbes?.length || d.telemetry || d.netconf || d.restconf);
    // Endgeräte und Access Points bekommen den Reiter «Betrieb» für LLDP (IEEE 802.1AB).
    const opsLldp = canLldp(d.type) && (ui.has('net.lldp') || d.lldp);
    if (d.type !== 'clientgroup' && (opsManage || opsLldp)) list.push('operations');
    // Monitoring-Dashboard: aggregierte Übersicht für eine Überwachungsstation (nur in der Simulation).
    if (editor.acting && canHostServices(d.type) && (ui.has('net.monitoring') || d.snmpManager || d.metricsServer || d.flowCollector || d.telemetryCollector)) list.push('monitoring');
    if (canQos(d.type) && (ui.has('net.qos') || d.qos || d.interfaces.some((i) => i.rate))) list.push('qos');
    if (d.type === 'ipphone' || (canHostServices(d.type) && (ui.has('service.voip') || d.sipServer))) list.push('voip');
    if ((canSupplyPoe(d.type) && (ui.has('net.poe') || d.poe)) || (canBePowered(d.type) && (ui.has('net.poe') || needsPoe(d)))) list.push('poe');
    if (d.type === 'accesspoint' || (role === 'endpoint' && canUseWifi(d) && ui.has('medium.wireless'))) list.push('wlan');
    if (canBluetooth(d.type) && (ui.has('medium.bluetooth') || d.bluetooth)) list.push('bluetooth');
    if (canBle(d.type) && (ui.has('medium.ble') || d.ble)) list.push('ble');
    if (role === 'endpoint' && ui.has('service.mail') && d.type !== 'clientgroup' && d.type !== 'ipphone' && d.type !== 'camera') list.push('mail');
    if (canHostServices(d.type)) list.push('services');
    if (d.type === 'modem' || d.type === 'cpe') list.push('modem');
    if (d.type === 'wlc') list.push('wlans', 'aps', 'clients');
    // Unmanaged Switch: nichts einzustellen ausser Anschlüssen (und PoE, falls vorhanden).
    if (d.unmanaged) return list.filter((id) => ['general', 'state', 'ports', 'poe'].includes(id));
    return list;
  });

  const tab = $derived.by((): TabId => {
    const wanted = win.tab as TabId | undefined;
    return wanted && tabs.includes(wanted) ? wanted : (tabs[0] ?? 'general');
  });

  const HELP: Partial<Record<TabId, string>> = { routing: 'routing', nat: 'nat', relay: 'dhcp', dhcp: 'dhcp', wlan: 'wlan', bluetooth: 'bluetooth', ble: 'ble', wlans: 'wlc', aps: 'wlc', clients: 'wlc', mail: 'mail', switching: 'vlan', services: 'dhcp', firewall: 'firewall', acl: 'acl', vrf: 'vrf', vpn: 'vpn', poe: 'poe', qos: 'qos', voip: 'voip', security: 'l2security', redundancy: 'vrrp', operations: 'ntp' };

  // Gerät gelöscht oder Projekt gewechselt: schliessen.
  $effect(() => {
    if (!device) dialogs.closeDevice(win.key);
  });

  // Neu geöffnet: Fokus ins Fenster, damit Tasten (Esc, Bild↑/↓) wirken.
  $effect(() => {
    queueMicrotask(() => dialog?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
  });

  function close() {
    commitInput();
    dialogs.closeDevice(win.key);
  }

  // --- Verschieben ------------------------------------------------------------
  let drag: { dx: number; dy: number } | null = null;
  function onHeadDown(event: PointerEvent) {
    if (event.button !== 0 || (event.target as Element).closest('button')) return;
    drag = { dx: event.clientX - win.x, dy: event.clientY - win.y };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }
  /**
   * Oberste erlaubte Lage: unter der Menüleiste (und den Leisten darüber, z.B. beim Ansehen einer
   * Session in der Admin-Konsole). Die Menüleiste liegt über den Fenstern, damit ihre Menüs sichtbar
   * bleiben; ein Fenster darf darum nie mit dem Kopf darunter rutschen, sonst lässt es sich nicht mehr fassen.
   */
  function topLimit(): number {
    const bar = document.querySelector('.menubar');
    return bar ? Math.max(0, Math.ceil(bar.getBoundingClientRect().bottom)) : 0;
  }
  function onHeadMove(event: PointerEvent) {
    if (!drag) return;
    // Immer ein Stück des Kopfes sichtbar lassen.
    win.x = Math.min(window.innerWidth - 120, Math.max(-dialog.offsetWidth + 160, event.clientX - drag.dx));
    win.y = Math.min(window.innerHeight - 48, Math.max(topLimit(), event.clientY - drag.dy));
  }
  /** Beim Öffnen und wenn sich das Fenster der App ändert: Kopf unter der Menüleiste halten. */
  function keepVisible() {
    const top = topLimit();
    if (win.y < top) win.y = top + 4;
    if (win.y > window.innerHeight - 48) win.y = Math.max(top, window.innerHeight - 48);
  }
  $effect(() => {
    keepVisible();
    window.addEventListener('resize', keepVisible);
    return () => window.removeEventListener('resize', keepVisible);
  });
  function onHeadUp() {
    drag = null;
  }

  /** Offene Eingabe zuerst speichern (Formulare speichern beim Verlassen des Feldes). */
  function commitInput() {
    const active = document.activeElement;
    if (active instanceof HTMLElement && dialog.contains(active) && active.matches('input, textarea, select')) active.blur();
  }

  function select(id: TabId) {
    commitInput();
    win.tab = id;
  }

  /** Zum vorherigen (-1) oder nächsten (+1) Gerät. */
  function step(delta: number) {
    if (order.length < 2 || position < 0) return;
    const next = order[(position + delta + order.length) % order.length]!;
    commitInput();
    dialogs.switchDevice(win.key, next.id);
    editor.select({ kind: 'device', id: next.id });
  }

  function onkeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    const typing = !!target.closest('input, textarea, select, [contenteditable]');
    // Eigene Tasten: Kürzel des Hauptfensters (z.B. Entf = Gerät löschen) wirken hier nicht.
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      step(event.key === 'PageUp' ? -1 : 1);
    } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && (event.altKey || (!typing && !target.closest('[role="tablist"]')))) {
      event.preventDefault();
      step(event.key === 'ArrowLeft' ? -1 : 1);
    }
  }

  /** Reiterleiste: Pfeiltasten wechseln den Reiter (WAI-ARIA Tabs). */
  function onTabKey(event: KeyboardEvent) {
    if (event.altKey || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    event.stopPropagation();
    const i = tabs.indexOf(tab);
    const next = tabs[(i + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + tabs.length) % tabs.length]!;
    select(next);
    queueMicrotask(() => (document.getElementById(`${uid}-tab-${next}`) as HTMLElement | null)?.focus());
  }
</script>

<div
  bind:this={dialog}
  class="device-window"
  class:front
  role="dialog"
  aria-labelledby="{uid}-title"
  tabindex="-1"
  style:left="{win.x}px"
  style:top="{win.y}px"
  style:z-index={40 + rank}
  {onkeydown}
  onpointerdown={() => dialogs.focusDevice(win.key)}
  onfocusin={() => dialogs.focusDevice(win.key)}
>
  {#if device}
    <!-- Ziehen am Kopf ist eine Ergänzung; das Fenster ist auch ohne Verschieben voll bedienbar. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <header onpointerdown={onHeadDown} onpointermove={onHeadMove} onpointerup={onHeadUp} onpointercancel={onHeadUp}>
      <button class="nav" onclick={() => step(-1)} disabled={order.length < 2} aria-label={t('deviceDialog.prev')} title="{t('deviceDialog.prev')} (Bild↑)">◀</button>
      <svg class="icon role-{DEVICE_SPECS[device.type].role}" viewBox="-30 -25 60 50" aria-hidden="true"><DeviceIcon type={device.type} variant={device.variant} /></svg>
      <div class="title">
        <h2 id="{uid}-title">{device.name}</h2>
        <span class="muted">{typeLabel(device.type)} · {t('deviceDialog.position', { n: position + 1, total: order.length })}</span>
      </div>
      <button class="nav" onclick={() => step(1)} disabled={order.length < 2} aria-label={t('deviceDialog.next')} title="{t('deviceDialog.next')} (Bild↓)">▶</button>
      <span class="spacer"></span>
      {#if HELP[tab]}
        <button class="ghost" onclick={() => dialogs.showHelp(HELP[tab])} title={t('help.contextHint')} aria-label={t('menu.help.help')}><Icon name="help" size={16} /></button>
      {/if}
      <button class="ghost close" onclick={close} aria-label={t('about.close')}>✕</button>
    </header>

    <div class="tabs" role="tablist" aria-label={t('deviceDialog.tabs')} tabindex="-1" onkeydown={onTabKey}>
      {#each tabs as id (id)}
        <button id="{uid}-tab-{id}" role="tab" aria-selected={tab === id} aria-controls="{uid}-panel" tabindex={tab === id ? 0 : -1} onclick={() => select(id)}>
          {t(`deviceDialog.tab.${id}`)}
        </button>
      {/each}
    </div>

    <div id="{uid}-panel" class="panel" role="tabpanel" aria-labelledby="{uid}-tab-{tab}">
      {#if !editor.editable && tab !== 'state'}
        <p class="locked" role="status">
          <span>{t('deviceDialog.simLocked')}</span>
          <button onclick={() => editor.setMode('design')}>{t('deviceDialog.toDesign')}</button>
        </p>
      {/if}
      {#key device.id + tab}
        {#if tab === 'general'}
          <div class="cols">
            <div><DeviceBasics {device} full /></div>
            {#if editor.editable}
              <div class="actions">
                <button onclick={() => editor.duplicateSelection()} disabled={editor.selection?.kind !== 'device' || editor.selection.id !== device.id}><Icon name="copy" size={15} /> {t('menu.edit.duplicate')}</button>
                <button class="danger" onclick={() => (editor.select({ kind: 'device', id: device.id }), editor.deleteSelection())}><Icon name="trash" size={15} /> {t('inspector.delete')}</button>
                {#if DEVICE_SPECS[device.type].role === 'endpoint'}
                  <button onclick={() => (editor.acting || editor.setMode('simulation'), openDesktop(device.id, 'terminal'))} title={t('deviceDialog.openConsoleHint')}><Icon name="terminal" size={15} /> {t('deviceDialog.openConsole')}</button>
                {/if}
                {#if hasCli(device)}
                  <!-- Wie «copy running-config startup-config» auf der Befehlszeile, ohne Befehlszeile. -->
                  {@const saved = configSaved(device)}
                  <button onclick={() => editor.apply(setStartupConfig(editor.topology, device.id, runningConfig(device).join('\n')))} disabled={saved} title={t('deviceDialog.saveConfigHint')}><Icon name="save" size="1.1em" inline /> {t('deviceDialog.saveConfig')}</button>
                  <span class="muted small" class:dirty={!saved}>{saved ? t('cli.saved') : device.startupConfig ? t('cli.changed') : t('cli.notSaved')}</span>
                {/if}
              </div>
            {/if}
          </div>
          {#if ui.has('tool.physical') || device.usbLocked || device.surgeProtection || device.diskEncrypted}<PhysicalProtection {device} />{/if}
          {#if canInstall(device.type) && (ui.has('net.dot1x') || device.dot1x)}<Dot1xSupplicant {device} />{/if}
          {#if canInstall(device.type) && (ui.has('net.directory') || device.directory)}<DirectoryClientForm {device} />{/if}
        {:else if tab === 'state'}
          {#if DEVICE_SPECS[device.type].role === 'endpoint'}<HostPanel {device} />{:else}<NetDevicePanel {device} />{/if}
        {:else if tab === 'monitoring'}
          <MonitoringDashboard {device} />
        {:else if tab === 'addresses'}
          {#if DEVICE_SPECS[device.type].role === 'endpoint'}
            {#if editor.ipMode !== 'ipv6'}<HostConfigForm {device} />{/if}
            {#if editor.ipMode !== 'ipv4'}<Host6Form {device} />{/if}
            {#if device.type === 'nas' && device.interfaces.length > 1 && editor.ipMode !== 'ipv6'}<NasConfig {device} />{/if}
          {:else if device.type === 'l3switch' || device.type === 'switch'}
            <SviConfig {device} />
          {:else if device.type === 'cpe'}
            <CpeConfig {device} />
          {:else if editor.ipMode !== 'ipv6'}
            <RouterConfig {device} part="interfaces" />
          {/if}
          {#if editor.ipMode !== 'ipv4' && (isRouterType(device.type) || device.type === 'cpe' || device.type === 'l3switch')}<Ipv6Interfaces {device} />{/if}
        {:else if tab === 'group'}
          <GroupConfig {device} />
        {:else if tab === 'ports'}
          {#if isSwitchType(device.type) || isRouterLike(device.type)}
            <h3>{t('panel.title')}</h3>
            <PortPanel {device} />
          {/if}
          <h3>{t('inspector.interfaces')}</h3>
          <PortTable {device} />
        {:else if tab === 'routing'}
          {#if canAutoRoute(device.type)}<RoutingModeForm {device} />{/if}
          {#if editor.ipMode !== 'ipv6'}
            <h3 data-help="routing">{editor.acting ? t('routing.title') : t('deviceDialog.routingTitle')}</h3>
            <RoutingEditor {device} />
          {/if}
          {#if editor.ipMode !== 'ipv4'}<Routing6Editor {device} />{/if}
          {#if !canAutoRoute(device.type) || routingModeOf(device) === 'dynamic'}<RoutingProtocols {device} />{/if}
          {#if isRouterLike(device.type) && ui.has('net.sdwan')}<SdwanEditor {device} />{/if}
        {:else if tab === 'nat'}
          <RouterConfig {device} part="nat" />
        {:else if tab === 'dhcp'}
          <h3>{t('services.dhcp')}</h3>
          <DhcpServerForm {device} />
        {:else if tab === 'firewall'}
          <FirewallConfig {device} />
        {:else if tab === 'acl'}
          <AclConfig {device} />
        {:else if tab === 'vrf'}
          <VrfConfig {device} />
        {:else if tab === 'vpn'}
          {#if isRouterLike(device.type)}
            <VpnConfig {device} />
            <RemoteVpnConfig {device} />
            <WgServerConfig {device} />
          {:else}
            <VpnClientConfig {device} />
            <WgClientConfig {device} />
          {/if}
        {:else if tab === 'redundancy'}
          <VrrpConfig {device} />
        {:else if tab === 'relay'}
          <DhcpPoolConfig {device} />
        {:else if tab === 'switching'}
          <SwitchConfig {device} />
          {#if device.type === 'l3switch' && ui.has('net.vxlan')}<VxlanConfig {device} />{/if}
        {:else if tab === 'security'}
          {#if isSwitchType(device.type) && device.type !== 'accesspoint' && (ui.has('net.l2security') || device.dhcpSnooping || device.interfaces.some((i) => i.portSecurity || i.bpduGuard))}<L2SecurityConfig {device} />{/if}
          {#if isSwitchType(device.type) && device.type !== 'accesspoint' && (ui.has('net.dot1x') || device.radius || device.interfaces.some((i) => i.dot1x))}<Dot1xSwitchConfig {device} />{/if}
          {#if canLog(device.type) && (ui.has('net.syslog') || device.syslog)}<SyslogConfig {device} />{/if}
        {:else if tab === 'operations'}
          <OperationsConfig {device} />
        {:else if tab === 'qos'}
          <QosConfig {device} />
        {:else if tab === 'voip'}
          <VoipConfig {device} />
        {:else if tab === 'poe'}
          <PoeConfig {device} />
        {:else if tab === 'wlan'}
          {#if device.type === 'accesspoint'}<WlanConfig {device} />{:else}<h3>{t('wifi.title')}</h3><WifiClientForm {device} />{/if}
        {:else if tab === 'bluetooth'}
          <BluetoothForm {device} />
        {:else if tab === 'ble'}
          <BleForm {device} />
        {:else if tab === 'mail'}
          <h3>{t('mailAccount.title')}</h3>
          <MailAccountForm {device} />
        {:else if tab === 'services'}
          <Services {device} />
        {:else if tab === 'modem'}
          <ModemConfig {device} />
        {:else if tab === 'wlans' || tab === 'aps' || tab === 'clients'}
          <WlcConfig {device} section={tab} />
        {/if}
      {/key}
    </div>
    <footer class="muted">{t('deviceDialog.footer')}</footer>
  {/if}
  <ResizeGrip target={() => dialog} setX={(x) => (win.x = x)} minWidth={420} minHeight={280} />
</div>

<style>
  .device-window {
    position: fixed;
    width: min(820px, calc(100vw - 32px));
    height: min(600px, calc(100vh - 80px));
    min-width: 420px;
    min-height: 280px;
    max-width: calc(100vw - 16px);
    max-height: calc(100vh - 16px);
    display: flex;
    flex-direction: column;
    border: 1px solid var(--border);
    border-radius: 12px;
    background: var(--surface);
    color: var(--text);
    overflow: hidden;
    resize: both;
    box-shadow: 0 12px 34px rgba(15, 23, 42, 0.22);
  }
  .device-window.front {
    box-shadow: 0 16px 44px rgba(15, 23, 42, 0.34);
    border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  }
  .device-window:not(.front) header {
    opacity: 0.85;
  }
  header {
    cursor: move;
    user-select: none;
    touch-action: none;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
  }
  .icon {
    width: 40px;
    height: 34px;
    flex: none;
  }
  .title h2 {
    margin: 0;
    font-size: 1.1rem;
  }
  .title .muted {
    font-size: 0.78rem;
  }
  .nav {
    width: 34px;
    height: 34px;
    padding: 0;
    font-size: 0.9rem;
    border-radius: 50%;
  }
  .spacer {
    flex: 1;
  }
  .ghost {
    border-color: transparent;
    background: transparent;
    color: var(--muted);
  }
  .close {
    font-size: 1rem;
  }
  .tabs {
    display: flex;
    gap: 2px;
    padding: 0 10px;
    border-bottom: 1px solid var(--border);
    overflow-x: auto;
    flex: none;
  }
  .tabs button {
    border: none;
    border-bottom: 3px solid transparent;
    border-radius: 0;
    background: none;
    padding: 9px 12px 7px;
    font-size: 0.85rem;
    white-space: nowrap;
    color: var(--muted);
  }
  .tabs button[aria-selected='true'] {
    color: var(--text);
    font-weight: 600;
    border-bottom-color: var(--accent);
  }
  .tabs button:hover {
    color: var(--text);
    background: var(--hover);
  }
  .panel {
    flex: 1;
    overflow-y: auto;
    padding: 6px 20px 16px;
  }
  .panel :global(h3) {
    margin: 14px 0 8px;
    font-size: 0.92rem;
  }
  .cols {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 24px;
    align-items: start;
    padding-top: 12px;
    max-width: 640px;
  }
  .actions {
    display: grid;
    gap: 6px;
  }
  .actions .dirty {
    color: var(--warn, #b45309);
  }
  .actions button {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .danger {
    color: var(--danger);
    border-color: var(--danger);
  }
  footer {
    padding: 6px 14px;
    border-top: 1px solid var(--border);
    font-size: 0.75rem;
    flex: none;
  }
  .muted {
    color: var(--muted);
  }
  @media (max-width: 640px) {
    .cols {
      grid-template-columns: 1fr;
    }
  }
  .locked {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin: 0 0 10px;
    padding: 6px 10px;
    font-size: 0.8rem;
    color: var(--text);
    background: var(--warning-soft);
    border: 1px solid var(--border);
    border-radius: 6px;
  }
  .locked span {
    flex: 1;
  }
</style>
