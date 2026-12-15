<script lang="ts">
  import { setDot1x, setRadiusClient, type Device } from '../../core';
  import { t } from '../../i18n';
  import { interfaceLabel } from '../labels';
  import { editor } from '../state/editor.svelte';
  import { simStore } from '../state/sim.svelte';

  /**
   * 802.1X am Switch (Authenticator, IEEE 802.1X): Jeder Zugangsport mit «802.1X» bleibt gesperrt, bis
   * sich das Gerät per EAP am RADIUS-Server anmeldet. Serveradresse und gemeinsames Geheimnis gelten
   * für den ganzen Switch (RADIUS-Client).
   */
  let { device }: { device: Device } = $props();
  const ports = $derived(device.interfaces.filter((i) => !i.sfpSlot || i.sfp));
  const sessions = $derived((simStore.tick, editor.acting ? (simStore.sim?.getDeviceState(device.id) as { dot1x?: { port: number; mac: string; user?: string; authorized: boolean; vlan?: number }[] } | undefined)?.dot1x : undefined));
  let error = $state<string | null>(null);

  function radius(server: string, secret: string) {
    const result = setRadiusClient(editor.topology, device.id, server, secret);
    error = result.ok ? null : t(`error.${result.error.code}`, result.error.params);
    if (result.ok) editor.applyConfig(result.value);
  }
  function port(iface: number, on: boolean) {
    const result = setDot1x(editor.topology, device.id, iface, on);
    error = result.ok ? null : t(`error.${result.error.code}`, result.error.params);
    if (result.ok) editor.applyConfig(result.value);
  }
</script>

<h3 data-help="dot1x">{t('dot1x.switchTitle')}</h3>
<div class="radius">
  <label class="field">
    <span>{t('dot1x.server')}</span>
    <input type="text" placeholder="192.168.1.5" value={device.radius?.server ?? ''} disabled={editor.viewOnly} onchange={(e) => radius(e.currentTarget.value, device.radius?.secret ?? 'radius123')} />
  </label>
  <label class="field">
    <span>{t('dot1x.secret')}</span>
    <input type="text" value={device.radius?.secret ?? ''} disabled={editor.viewOnly || !device.radius} onchange={(e) => radius(device.radius?.server ?? '', e.currentTarget.value)} />
  </label>
</div>
<small class="muted">{t('dot1x.serverHint')}</small>
{#if error}<p class="error" role="alert">{error}</p>{/if}
<table>
  <thead>
    <tr><th>{t('dot1x.port')}</th><th title={t('dot1x.controlHint')}>{t('dot1x.control')}</th>{#if sessions}<th>{t('dot1x.sessionState')}</th>{/if}</tr>
  </thead>
  <tbody>
    {#each ports as p (p.index)}
      {@const s = sessions?.find((x) => x.port === p.index)}
      <tr>
        <td>{interfaceLabel(device, p.index)}</td>
        <td><input type="checkbox" aria-label={t('dot1x.controlFor', { port: interfaceLabel(device, p.index) })} checked={!!p.dot1x} disabled={editor.viewOnly} onchange={(e) => port(p.index, e.currentTarget.checked)} /></td>
        {#if sessions}
          <td class:ok={s?.authorized} class:bad={s && !s.authorized}>
            {#if !p.dot1x}—{:else if !s}{t('dot1x.unauth')}{:else if s.authorized}{t('dot1x.auth', { user: s.user ?? '?', vlan: s.vlan ? ` · VLAN ${s.vlan}` : '' })}{:else}{t('dot1x.blocked')}{/if}
          </td>
        {/if}
      </tr>
    {/each}
  </tbody>
</table>
<p class="muted small">{t('dot1x.cli')}</p>

<style>
  .radius {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
  }
  .field {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  small {
    display: block;
    color: var(--muted);
  }
  table {
    border-collapse: collapse;
    width: 100%;
    margin-top: 8px;
  }
  th,
  td {
    text-align: left;
    padding: 3px 8px;
    border-bottom: 1px solid var(--border);
  }
  .ok {
    color: var(--ok, green);
  }
  .bad {
    color: var(--danger);
  }
  .error {
    color: var(--danger);
  }
</style>
