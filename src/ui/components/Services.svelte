<script lang="ts">
  import { canCa, canFileShare, canInstall, canReverseProxy, type Device } from '../../core';
  import { t } from '../../i18n';
  import { ui } from '../state/ui.svelte';
  import DhcpServerForm from './DhcpServerForm.svelte';
  import DnsServerForm from './DnsServerForm.svelte';
  import MailServerForm from './MailServerForm.svelte';
  import WebServerForm from './WebServerForm.svelte';
  import SyslogConfig from './SyslogConfig.svelte';
  import LoadBalancerConfig from './LoadBalancerConfig.svelte';
  import ContainerConfig from './ContainerConfig.svelte';
  import NtpServerConfig from './NtpServerConfig.svelte';
  import SnmpManagerConfig from './SnmpManagerConfig.svelte';
  import FlowCollectorConfig from './FlowCollectorConfig.svelte';
  import TelemetryCollectorConfig from './TelemetryCollectorConfig.svelte';
  import MetricsExporterConfig from './MetricsExporterConfig.svelte';
  import MetricsServerConfig from './MetricsServerConfig.svelte';
  import TftpServerConfig from './TftpServerConfig.svelte';
  import BackupConfig from './BackupConfig.svelte';
  import RadiusServerForm from './RadiusServerForm.svelte';
  import DirectoryServerForm from './DirectoryServerForm.svelte';
  import FileShareConfig from './FileShareConfig.svelte';
  import ReverseProxyConfig from './ReverseProxyConfig.svelte';
  import CertAuthorityConfig from './CertAuthorityConfig.svelte';
  import TrustStore from './TrustStore.svelte';

  /**
   * Entwurfsmodus, Rechner: Server-Dienste als Reiter (wie der Aufgabenkatalog). Der gewählte Reiter
   * bleibt beim Einschalten eines Dienstes und beim Wechsel des Geräts stehen und wird gespeichert.
   */
  let { device }: { device: Device } = $props();

  const STORE = 'netzwerk-simulator.serviceTab';
  const HELP: Record<string, string> = { dhcp: 'dhcp', dns: 'dns', web: 'web', mail: 'mail', syslog: 'syslog', loadbalancer: 'loadbalancer', reverseproxy: 'reverseproxy', ca: 'certs', trust: 'certs', fileshare: 'fileshare', ntp: 'ntp', snmp: 'snmp', tftp: 'tftp', backup: 'backup', radius: 'dot1x', directory: 'directory', containers: 'containers' };
  /** Funktionsschalter je Dienst. */
  const FEATURE: Record<string, string> = { syslog: 'net.syslog', ntp: 'net.ntp', snmp: 'net.snmp', flow: 'net.flow', metrics: 'net.metrics', metricsServer: 'net.metrics', telemetryCollector: 'net.telemetry', radius: 'net.dot1x', directory: 'net.directory', ca: 'service.certs', trust: 'service.certs', containers: 'net.containers' };

  const services = $derived(
    [
      { key: 'dhcp', active: !!device.dhcpServer },
      { key: 'dns', active: !!device.dnsServer },
      { key: 'web', active: !!device.webServer },
      { key: 'mail', active: !!device.mailServer },
      { key: 'syslog', active: !!device.syslogServer || !!device.syslog },
      ...(device.type === 'server' ? [{ key: 'loadbalancer', active: !!device.loadBalancer }] : []),
      ...(device.type === 'server' ? [{ key: 'containers', active: !!device.containerHost }] : []),
      ...(canReverseProxy(device.type) ? [{ key: 'reverseproxy', active: !!device.reverseProxy }] : []),
      ...(canCa(device.type) ? [{ key: 'ca', active: !!device.ca }] : []),
      ...(canInstall(device.type) ? [{ key: 'trust', active: !!device.trustedCas?.length }] : []),
      ...(canFileShare(device.type) ? [{ key: 'fileshare', active: !!device.fileShare }] : []),
      { key: 'ntp', active: !!device.ntpServer },
      { key: 'snmp', active: !!device.snmpManager },
      { key: 'flow', active: !!device.flowCollector },
      { key: 'metrics', active: !!device.metricsExporter },
      { key: 'metricsServer', active: !!device.metricsServer },
      { key: 'telemetryCollector', active: !!device.telemetryCollector },
      { key: 'tftp', active: !!device.tftpServer },
      { key: 'backup', active: !!device.backupServer || !!device.backupJob },
      { key: 'radius', active: !!device.radiusServer },
      { key: 'directory', active: !!device.directoryServer },
    ].filter((s) => s.active || ui.has(FEATURE[s.key] ?? `service.${s.key}`)),
  );

  function stored(): string | null {
    try {
      return window.localStorage.getItem(STORE);
    } catch {
      return null;
    }
  }
  let chosen = $state(stored());
  /** Gespeicherter Reiter, falls es ihn hier gibt; sonst der erste aktive Dienst, sonst der erste. */
  const current = $derived(services.find((s) => s.key === chosen) ?? services.find((s) => s.active) ?? services[0]);

  function choose(key: string) {
    chosen = key;
    try {
      window.localStorage.setItem(STORE, key);
    } catch {
      // Ohne Speicher gilt die Wahl bis zum Neuladen.
    }
  }
  function keyNav(event: KeyboardEvent) {
    const i = services.findIndex((s) => s.key === current?.key);
    const n = services.length;
    const next = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? n - 1 : null;
    if (next === null || !n) return;
    event.preventDefault();
    const key = services[(next + n) % n]!.key;
    choose(key);
    (event.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-service="${key}"]`)?.focus();
  }
</script>

{#if services.length && current}
  <h3>{t('services.title')} <span class="count">{t('services.activeCount', { n: services.filter((s) => s.active).length, total: services.length })}</span></h3>
  <div class="tabs" role="tablist" aria-label={t('services.title')} tabindex="-1" onkeydown={keyNav}>
    {#each services as service (service.key)}
      <button
        type="button"
        role="tab"
        id="service-tab-{service.key}"
        data-service={service.key}
        aria-selected={current.key === service.key}
        aria-controls="service-panel"
        tabindex={current.key === service.key ? 0 : -1}
        class:active={current.key === service.key}
        title={t(service.active ? 'services.on' : 'services.off')}
        onclick={() => choose(service.key)}
      >
        <span class="dot" class:on={service.active} aria-hidden="true"></span>
        {t(`services.${service.key}`)}
        <span class="visually-hidden">({t(service.active ? 'services.on' : 'services.off')})</span>
      </button>
    {/each}
  </div>
  <div class="panel" id="service-panel" role="tabpanel" aria-labelledby="service-tab-{current.key}" data-help={HELP[current.key]}>
    {#key current.key}
      {#if current.key === 'dhcp'}
        <DhcpServerForm {device} />
      {:else if current.key === 'dns'}
        <DnsServerForm {device} />
      {:else if current.key === 'web'}
        <WebServerForm {device} />
      {:else if current.key === 'syslog'}
        <SyslogConfig {device} server />
      {:else if current.key === 'loadbalancer'}
        <LoadBalancerConfig {device} />
      {:else if current.key === 'containers'}
        <ContainerConfig {device} />
      {:else if current.key === 'reverseproxy'}
        <ReverseProxyConfig {device} />
      {:else if current.key === 'ca'}
        <CertAuthorityConfig {device} />
      {:else if current.key === 'trust'}
        <TrustStore {device} />
      {:else if current.key === 'fileshare'}
        <FileShareConfig {device} />
      {:else if current.key === 'ntp'}
        <NtpServerConfig {device} />
      {:else if current.key === 'snmp'}
        <SnmpManagerConfig {device} />
      {:else if current.key === 'flow'}
        <FlowCollectorConfig {device} />
      {:else if current.key === 'telemetryCollector'}
        <TelemetryCollectorConfig {device} />
      {:else if current.key === 'metrics'}
        <MetricsExporterConfig {device} />
      {:else if current.key === 'metricsServer'}
        <MetricsServerConfig {device} />
      {:else if current.key === 'tftp'}
        <TftpServerConfig {device} />
      {:else if current.key === 'backup'}
        <BackupConfig {device} />
      {:else if current.key === 'radius'}
        <RadiusServerForm {device} />
      {:else if current.key === 'directory'}
        <DirectoryServerForm {device} />
      {:else}
        <MailServerForm {device} />
      {/if}
    {/key}
  </div>
{/if}

<style>
  h3 {
    margin: 16px 0 6px;
    font-size: 0.85rem;
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .count {
    font-weight: normal;
    font-size: 0.75rem;
    color: var(--muted);
  }
  .tabs {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    padding: 4px;
    margin: 0 0 8px;
    border-radius: 10px;
    background: color-mix(in srgb, var(--text) 6%, var(--surface));
  }
  .tabs button {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 12px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--muted);
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
  }
  .tabs button:hover {
    color: var(--text);
    background: color-mix(in srgb, var(--text) 5%, transparent);
  }
  .tabs button.active {
    color: var(--text);
    background: var(--surface);
    border-color: var(--border);
    box-shadow: 0 1px 3px color-mix(in srgb, #000 12%, transparent);
  }
  .tabs button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid var(--muted);
  }
  .dot.on {
    background: var(--distribution);
    border-color: var(--distribution);
  }
  .panel {
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px 10px 10px;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
</style>
