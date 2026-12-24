<script lang="ts">
  import type { Device, SdwanPolicy } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';
  import { interfaceLabel } from '../labels';

  /**
   * SD-WAN: richtlinienbasierte Pfadwahl über mehrere Uplinks. Jede Richtlinie
   * lenkt eine Verkehrsart (Protokoll/Zielport) über bevorzugte Anschlüsse; der
   * erste bevorzugte, der oben ist, wird genommen, sonst die normale Wegwahl.
   */
  let { device }: { device: Device } = $props();

  const policies = $derived(device.sdwan ?? []);

  let draftName = $state('');
  let draftProto = $state<'' | 'tcp' | 'udp' | 'icmp'>('');
  let draftPort = $state('');
  let draftPrefer = $state<number[]>([]);
  let error = $state<string | null>(null);

  function labelOf(iface: number): string {
    const idx = device.interfaces.findIndex((f) => f.index === iface);
    return idx >= 0 ? interfaceLabel(device, idx) : String(iface);
  }

  function togglePrefer(iface: number) {
    draftPrefer = draftPrefer.includes(iface) ? draftPrefer.filter((i) => i !== iface) : [...draftPrefer, iface];
  }

  function save(next: SdwanPolicy[]): boolean {
    const failure = editor.setSdwan(device.id, next);
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
    return !failure;
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    const policy: SdwanPolicy = {
      name: draftName.trim() || t('sdwan.defaultName', { n: policies.length + 1 }),
      ...(draftProto ? { proto: draftProto } : {}),
      ...(draftPort.trim() ? { dstPort: Number(draftPort) } : {}),
      prefer: draftPrefer,
    };
    if (save([...policies, policy])) {
      draftName = '';
      draftProto = '';
      draftPort = '';
      draftPrefer = [];
    }
  }

  function remove(i: number) {
    save(policies.filter((_, j) => j !== i));
  }
</script>

<section class="sdwan" data-help="sdwan">
  <h3>{t('sdwan.title')}</h3>
  <p class="muted">{t('sdwan.intro')}</p>

  {#if policies.length === 0}<p class="muted">{t('sdwan.none')}</p>{/if}
  {#each policies as policy, i (i)}
    <article class="policy">
      <header>
        <strong>{policy.name}</strong>
        <button class="remove" disabled={!editor.editable} onclick={() => remove(i)} aria-label={t('sdwan.remove')} title={t('sdwan.remove')}>✕</button>
      </header>
      <dl>
        <dt>{t('sdwan.match')}</dt>
        <dd>{policy.proto ? policy.proto.toUpperCase() : t('sdwan.anyProto')}{policy.dstPort !== undefined ? `:${policy.dstPort}` : ''}{policy.dscp !== undefined ? ` · DSCP ${policy.dscp}` : ''}</dd>
        <dt>{t('sdwan.prefer')}</dt>
        <dd>{policy.prefer.map(labelOf).join(' → ')}</dd>
      </dl>
    </article>
  {/each}

  {#if editor.editable}
    <form onsubmit={add}>
      <h4>{t('sdwan.add')}</h4>
      <div class="grid">
        <label>{t('sdwan.name')}<input bind:value={draftName} maxlength="40" /></label>
        <label>{t('sdwan.proto')}
          <select bind:value={draftProto}>
            <option value="">{t('sdwan.anyProto')}</option>
            <option value="tcp">TCP</option>
            <option value="udp">UDP</option>
            <option value="icmp">ICMP</option>
          </select>
        </label>
        <label>{t('sdwan.port')}<input class="mono" bind:value={draftPort} inputmode="numeric" placeholder="80" /></label>
      </div>
      <fieldset class="uplinks">
        <legend>{t('sdwan.prefer')}</legend>
        {#each device.interfaces as iface (iface.index)}
          <label class="chk">
            <input type="checkbox" checked={draftPrefer.includes(iface.index)} onchange={() => togglePrefer(iface.index)} />
            {labelOf(iface.index)}{draftPrefer.includes(iface.index) ? ` (${draftPrefer.indexOf(iface.index) + 1})` : ''}
          </label>
        {/each}
      </fieldset>
      <button type="submit" disabled={draftPrefer.length === 0}>{t('sdwan.addButton')}</button>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    </form>
  {/if}
  <p class="muted hint">{t('sdwan.hint')}</p>
</section>

<style>
  h3 {
    margin: 10px 0 4px;
    font-size: 0.9rem;
  }
  h4 {
    margin: 12px 0 6px;
    font-size: 0.85rem;
  }
  .muted {
    color: var(--muted);
    font-size: 0.8rem;
    margin: 4px 0;
  }
  .policy {
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent, var(--border));
    border-radius: 6px;
    padding: 6px 10px;
    margin: 6px 0;
  }
  header {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .remove {
    margin-left: auto;
    padding: 0 6px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 12px;
    margin: 6px 0 0;
    font-size: 0.8rem;
  }
  dt {
    color: var(--muted);
  }
  dd {
    margin: 0;
  }
  .mono {
    font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 6px 10px;
    margin-bottom: 8px;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 0.78rem;
    color: var(--muted);
  }
  input,
  select {
    font-size: 0.8rem;
    padding: 3px 5px;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 4px;
  }
  .uplinks {
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 6px 10px;
    margin-bottom: 8px;
  }
  legend {
    font-size: 0.78rem;
    color: var(--muted);
    padding: 0 4px;
  }
  .chk {
    flex-direction: row;
    align-items: center;
    gap: 6px;
    color: var(--text);
    font-size: 0.8rem;
  }
  .error {
    color: var(--danger);
    font-size: 0.8rem;
  }
  .hint {
    font-size: 0.75rem;
    margin-top: 10px;
  }
</style>
