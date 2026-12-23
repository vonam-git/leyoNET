<script lang="ts">
  import { untrack } from 'svelte';
  import { DraftSync } from '../draftSync';
  import { CPE_LAN, formatIp6, ipv6Links, linkLocal, networkOf6, parseCidr6, type Device, type Link6 } from '../../core';
  import { t } from '../../i18n';
  import { autosave } from '../autosave';
  import { interfaceLabel } from '../labels';
  import { editor } from '../state/editor.svelte';
  import { ui } from '../state/ui.svelte';

  /**
   * IPv6-Adressen der Anschlüsse von Router, Internet-Box und Provider. Ein
   * Router kündigt das Präfix jedes Anschlusses per Router Advertisement an
   * (SLAAC); mit «DHCPv6» vergibt er die Adressen stattdessen selbst. Dazu
   * DS-Lite: an der Internet-Box die Adresse des AFTR, beim Provider der
   * Schalter «als AFTR arbeiten».
   */
  let { device, compact = false }: { device: Device; compact?: boolean } = $props();

  /**
   * Anschlüsse mit IPv6: CPE nur WAN und LAN (die LAN-Buchsen teilen sich ein Netz),
   * Layer-3-Switch seine VLAN-Interfaces (SVIs), sonst alle ausser seriellen.
   */
  const ports = $derived<Link6[]>(device.type === 'cpe' ? device.interfaces.filter((i) => i.index === 0 || i.index === CPE_LAN) : ipv6Links(device));
  const byIndex = (index: number) => ports.find((p) => p.index === index);
  const announces = $derived(device.type !== 'internet');

  let drafts = $state<Record<number, string>>({});
  let dnsDrafts = $state<Record<number, string>>({});
  let poolDrafts = $state<Record<number, string>>({});
  let dnsError = $state<{ index: number; text: string } | null>(null);
  let error = $state<{ index: number; text: string } | null>(null);
  let poolError = $state<{ index: number; text: string } | null>(null);
  let aftr = $state('');
  let aftrError = $state<string | null>(null);

  const sync = new DraftSync<{ drafts: Record<number, string>; dnsDrafts: Record<number, string>; poolDrafts: Record<number, string>; aftr: string }>();
  $effect(() => {
    const next = {
      drafts: Object.fromEntries(ports.map((i) => [i.index, i.ipv6 ?? ''])),
      dnsDrafts: Object.fromEntries(ports.map((i) => [i.index, i.dns6 ?? ''])),
      poolDrafts: Object.fromEntries(ports.map((i) => [i.index, i.pd6Pool ?? ''])),
      aftr: device.dsLite?.aftr ?? '',
    };
    const id = device.id;
    untrack(() => {
      const r = sync.sync(id, { drafts, dnsDrafts, poolDrafts, aftr }, next);
      drafts = { ...r.draft.drafts };
      dnsDrafts = { ...r.draft.dnsDrafts };
      poolDrafts = { ...r.draft.poolDrafts };
      aftr = r.draft.aftr;
      if (r.changed) {
        dnsError = null;
        error = null;
        poolError = null;
        aftrError = null;
      }
    });
  });

  function save(index: number, quiet: boolean): boolean {
    const draft = (drafts[index] ?? '').trim();
    if (draft === (byIndex(index)?.ipv6 ?? '')) return true;
    const failure = editor.setInterfaceIpv6(device.id, index, draft);
    if (failure) {
      if (!quiet) error = { index, text: t(`error.${failure.code}`, failure.params) };
      return false;
    }
    if (error?.index === index) error = null;
    return true;
  }

  /** DNS-Server, den das Netz im Router Advertisement (RDNSS) und per DHCPv6 erhält. */
  function saveDns(index: number, quiet: boolean): boolean {
    const draft = (dnsDrafts[index] ?? '').trim();
    if (draft === (byIndex(index)?.dns6 ?? '')) return true;
    const failure = editor.setInterfaceDns6(device.id, index, draft);
    if (failure) {
      if (!quiet) dnsError = { index, text: t(`error.${failure.code}`, failure.params) };
      return false;
    }
    if (dnsError?.index === index) dnsError = null;
    return true;
  }

  /** Präfix-Delegation, Server: das Präfix, aus dem delegiert wird. */
  function savePool(index: number, quiet: boolean): boolean {
    const draft = (poolDrafts[index] ?? '').trim();
    if (draft === (byIndex(index)?.pd6Pool ?? '')) return true;
    const failure = editor.setInterfacePd6Pool(device.id, index, draft);
    if (failure) {
      if (!quiet) poolError = { index, text: t(`error.${failure.code}`, failure.params) };
      return false;
    }
    if (poolError?.index === index) poolError = null;
    return true;
  }

  function saveAftr(quiet: boolean): boolean {
    const value = aftr.trim();
    if (value === (device.dsLite?.aftr ?? '')) return true;
    const failure = editor.setDsLite(device.id, value || null);
    if (failure) {
      if (!quiet) aftrError = t(`error.${failure.code}`, failure.params);
      return false;
    }
    aftrError = null;
    return true;
  }

  const prefixOf = (text: string | undefined) => {
    const c = text ? parseCidr6(text) : null;
    return c ? `${formatIp6(networkOf6(c.address, c.prefix))}/${c.prefix}` : '';
  };
</script>

<section class="v6" data-help="ipv6">
  <h3>{t('ipv6.interfaces')}</h3>
  {#each ports as iface (iface.index)}
    <form class="iface" use:autosave={(quiet) => save(iface.index, quiet)} onsubmit={(e) => (e.preventDefault(), save(iface.index, false))}>
      <span class="label">{interfaceLabel(device, iface.index)}</span>
      <input bind:value={drafts[iface.index]} placeholder="2001:db8:1::1/64" disabled={!editor.editable} aria-label={t('ipv6.addressOf', { iface: interfaceLabel(device, iface.index) })} aria-invalid={error?.index === iface.index} spellcheck="false" autocomplete="off" />
    </form>
    {#if error?.index === iface.index}<p class="error" role="alert">{error.text}</p>{/if}
    {#if !compact && iface.ipv6}
      <p class="muted">
        {t('ipv6.linkLocal')}: <code>{formatIp6(linkLocal(iface.mac))}</code>
        {#if announces && !(device.type === 'cpe' && iface.index === 0)}· {t(iface.dhcp6 ? 'ipv6.announceDhcp' : 'ipv6.announceSlaac', { prefix: prefixOf(iface.ipv6) })}{/if}
      </p>
      {#if announces && !(device.type === 'cpe' && iface.index === 0)}
        <label class="check">
          <input type="checkbox" checked={!!iface.dhcp6} disabled={!editor.editable} onchange={(e) => editor.setInterfaceDhcp6(device.id, iface.index, e.currentTarget.checked)} />
          {t('ipv6.dhcp6')}
        </label>
        <form class="iface" use:autosave={(quiet) => saveDns(iface.index, quiet)} onsubmit={(e) => (e.preventDefault(), saveDns(iface.index, false))}>
          <span class="label">DNS</span>
          <input bind:value={dnsDrafts[iface.index]} placeholder="2001:db8:1::53" disabled={!editor.editable} aria-label={t('ipv6.dnsOf', { iface: interfaceLabel(device, iface.index) })} aria-invalid={dnsError?.index === iface.index} spellcheck="false" autocomplete="off" />
        </form>
        {#if dnsError?.index === iface.index}<p class="error" role="alert">{dnsError.text}</p>{/if}
      {/if}
    {/if}
    {#if !compact && announces && ui.has('net.dhcpv6pd') && !(device.type === 'cpe' && iface.index === CPE_LAN)}
      <div class="pd" data-help="dhcpv6pd">
        <label class="check">
          <input type="checkbox" checked={!!iface.pd6Client} disabled={!editor.editable} onchange={(e) => editor.setInterfacePd6Client(device.id, iface.index, e.currentTarget.checked)} />
          {t('ipv6.pd.client')}
        </label>
        <label class="check">
          <input type="checkbox" checked={!!iface.pd6Lan} disabled={!editor.editable} onchange={(e) => editor.setInterfacePd6Lan(device.id, iface.index, e.currentTarget.checked)} />
          {t('ipv6.pd.lanRecv')}
        </label>
        <form class="iface" use:autosave={(quiet) => savePool(iface.index, quiet)} onsubmit={(e) => (e.preventDefault(), savePool(iface.index, false))}>
          <span class="label">{t('ipv6.pd.pool')}</span>
          <input bind:value={poolDrafts[iface.index]} placeholder="2001:db8:ff00::/40" disabled={!editor.editable} aria-label={t('ipv6.pd.poolOf', { iface: interfaceLabel(device, iface.index) })} aria-invalid={poolError?.index === iface.index} spellcheck="false" autocomplete="off" />
        </form>
        {#if poolError?.index === iface.index}<p class="error" role="alert">{poolError.text}</p>{/if}
        {#if iface.pd6Pool}
          <label class="len">{t('ipv6.pd.len')} <input type="number" min="1" max="64" value={iface.pd6Len ?? 56} disabled={!editor.editable} onchange={(e) => editor.setInterfacePd6Len(device.id, iface.index, Number(e.currentTarget.value) || undefined)} /></label>
        {/if}
      </div>
    {/if}
  {/each}

  {#if device.type === 'cpe' && (ui.has('net.dsLite') || device.dsLite)}
    <h4 data-help="dsLite">DS-Lite</h4>
    <p class="muted">{t('dslite.cpeHint')}</p>
    <form class="iface" use:autosave={saveAftr} onsubmit={(e) => (e.preventDefault(), saveAftr(false))}>
      <span class="label">AFTR</span>
      <input bind:value={aftr} placeholder="2001:db8:ffff::1" disabled={!editor.editable} aria-label={t('dslite.aftr')} spellcheck="false" autocomplete="off" />
    </form>
    {#if aftrError}<p class="error" role="alert">{aftrError}</p>{/if}
  {/if}
  {#if device.type === 'internet' && (ui.has('net.dsLite') || device.aftr)}
    <h4 data-help="dsLite">DS-Lite</h4>
    <label class="check">
      <input type="checkbox" checked={!!device.aftr} disabled={!editor.editable} onchange={(e) => editor.setAftr(device.id, e.currentTarget.checked)} />
      {t('dslite.aftrRole')}
    </label>
    <p class="muted">{t('dslite.aftrHint', { address: device.cgnatAddress ?? '–' })}</p>
  {/if}
</section>

<style>
  .v6 {
    margin: 10px 0;
  }
  h3 {
    margin: 14px 0 6px;
    font-size: 0.85rem;
  }
  h4 {
    margin: 12px 0 4px;
    font-size: 0.8rem;
  }
  .iface {
    display: grid;
    grid-template-columns: 4.5em minmax(0, 1fr);
    gap: 6px;
    align-items: center;
    margin-bottom: 4px;
  }
  .label {
    font-size: 0.8rem;
    font-weight: 600;
  }
  input:not([type='checkbox']) {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
    font-size: 0.85rem;
    padding: 4px 6px;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 6px;
    min-width: 0;
  }
  input[aria-invalid='true'] {
    border-color: var(--danger);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.8rem;
    margin: 2px 0 6px;
  }
  .check input {
    width: auto;
  }
  .pd {
    margin: 2px 0 8px;
    padding-left: 8px;
    border-left: 2px solid var(--border);
  }
  .len {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.8rem;
  }
  .len input {
    width: 4em;
  }
  .muted {
    margin: 0 0 4px;
    color: var(--muted);
    font-size: 0.75rem;
    word-break: break-all;
  }
  .error {
    margin: 0 0 6px;
    font-size: 0.8rem;
    color: var(--danger);
  }
</style>
