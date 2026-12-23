<script lang="ts">
  import { setReverseProxy, type Device, type ReverseProxyConfig, type ProxyRule } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Reverse Proxy auf einem Server: nimmt HTTP an und leitet jede Anfrage nach Host-Kopf und
   * Pfad an den passenden Webserver dahinter weiter (Schicht 7, anders als der Load Balancer).
   */
  let { device }: { device: Device } = $props();

  const config = $derived(device.reverseProxy);
  const locked = $derived(editor.viewOnly);
  let error = $state<string | null>(null);
  let draft = $state({ host: '', pathPrefix: '', backend: '' });

  function apply(next: ReverseProxyConfig | null): boolean {
    const result = setReverseProxy(editor.topology, device.id, next);
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return false;
    }
    error = null;
    editor.applyConfig(result.value);
    return true;
  }

  function toggle(on: boolean) {
    apply(on ? { rules: [] } : null);
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    if (!config) return;
    const rule: ProxyRule = {
      ...(draft.host.trim() ? { host: draft.host.trim() } : {}),
      ...(draft.pathPrefix.trim() ? { pathPrefix: draft.pathPrefix.trim() } : {}),
      backend: draft.backend.trim(),
    };
    if (apply({ ...config, rules: [...config.rules, rule] })) draft = { host: '', pathPrefix: '', backend: '' };
  }

  function removeRule(index: number) {
    if (!config) return;
    apply({ ...config, rules: config.rules.filter((_, i) => i !== index) });
  }
</script>

<section class="proxy">
  <label class="toggle">
    <input type="checkbox" checked={!!config} disabled={locked} onchange={(e) => toggle(e.currentTarget.checked)} />
    {t('proxy.enable')}
  </label>

  {#if config}
    <p class="hint">{t('proxy.hint')}</p>
    <p class="tls">{device.serverCert ? t('proxy.tlsOn', { subject: device.serverCert.subject }) : t('proxy.tlsOff')}</p>

    <h4>{t('proxy.rules')}</h4>
    {#if config.rules.length === 0}<p class="hint">{t('proxy.none')}</p>{/if}
    <ul class="rules">
      {#each config.rules as r, i (i)}
        <li>
          <span class="match">{r.host || '*'}{r.pathPrefix ? ' ' + r.pathPrefix : ''}</span>
          <span class="arrow">→</span>
          <span class="backend">{r.backend}</span>
          {#if !locked}<button type="button" class="del" onclick={() => removeRule(i)} aria-label={t('proxy.remove')}>✕</button>{/if}
        </li>
      {/each}
    </ul>

    {#if !locked}
      <form class="add" onsubmit={add}>
        <input placeholder={t('proxy.host')} bind:value={draft.host} maxlength="60" spellcheck="false" autocomplete="off" />
        <input placeholder={t('proxy.pathPrefix')} bind:value={draft.pathPrefix} maxlength="60" spellcheck="false" autocomplete="off" />
        <input placeholder={t('proxy.backend')} bind:value={draft.backend} maxlength="60" spellcheck="false" autocomplete="off" />
        <button type="submit" disabled={!draft.backend.trim()}>{t('proxy.add')}</button>
      </form>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
  {/if}
</section>

<style>
  .proxy {
    display: grid;
    gap: 8px;
  }
  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.85rem;
  }
  .hint {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .tls {
    margin: 0;
    font-size: 0.78rem;
  }
  h4 {
    margin: 4px 0 0;
    font-size: 0.85rem;
  }
  .rules {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .rules li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 0.82rem;
  }
  .match,
  .backend {
    font-family: var(--mono, monospace);
  }
  .backend {
    font-weight: 600;
  }
  .arrow {
    color: var(--muted);
  }
  .del {
    margin-left: auto;
    border: none;
    background: none;
    color: var(--danger);
    cursor: pointer;
  }
  .add {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .add input {
    font: inherit;
    width: 8rem;
  }
  .err {
    margin: 0;
    color: var(--danger);
    font-size: 0.8rem;
  }
</style>
