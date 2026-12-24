<script lang="ts">
  import type { Container, ContainerHostConfig, Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Container-Host auf einem Server: internes Bridge-Netz mit Containern. Jeder
   * Container hat eine Adresse im Bridge-Netz; über veröffentlichte Ports ist
   * sein Dienst von aussen über den Host erreichbar (Portveröffentlichung, DNAT).
   */
  let { device }: { device: Device } = $props();

  const config = $derived(device.containerHost ?? null);
  let error = $state<string | null>(null);

  const DEFAULT: ContainerHostConfig = { subnet: '172.17.0.0/16', gateway: '172.17.0.1', containers: [] };

  function save(next: ContainerHostConfig | null): boolean {
    const failure = editor.setContainerHost(device.id, next);
    error = failure ? t(`error.${failure.code}`, failure.params) : null;
    return !failure;
  }

  function toggle(on: boolean) {
    save(on ? DEFAULT : null);
  }

  function patch(changes: Partial<ContainerHostConfig>) {
    if (config) save({ ...config, ...changes });
  }

  function webOf(c: Container): string {
    return c.web?.find((f) => f.path === '/index.html')?.content ?? '';
  }

  function addContainer() {
    if (!config) return;
    const n = config.containers.length + 1;
    const used = new Set(config.containers.map((c) => c.ip));
    let last = 2;
    while (used.has(`172.17.0.${last}`)) last++;
    const ip = config.subnet.startsWith('172.17.') ? `172.17.0.${last}` : config.gateway.replace(/\.\d+$/, `.${last + 1}`);
    patch({ containers: [...config.containers, { name: `web${n}`, image: 'webserver', ip, publish: [], web: [{ path: '/index.html', content: `<h1>Container web${n}</h1>` }] }] });
  }

  function updateContainer(i: number, changes: Partial<Container>) {
    if (!config) return;
    patch({ containers: config.containers.map((c, j) => (j === i ? { ...c, ...changes } : c)) });
  }

  function removeContainer(i: number) {
    if (!config) return;
    patch({ containers: config.containers.filter((_, j) => j !== i) });
  }

  function setWeb(i: number, content: string) {
    updateContainer(i, { web: [{ path: '/index.html', content }] });
  }

  function addPublish(i: number) {
    const c = config?.containers[i];
    if (!c) return;
    const nextHost = 8080 + (config?.containers.flatMap((x) => x.publish ?? []).length ?? 0);
    updateContainer(i, { publish: [...(c.publish ?? []), { hostPort: nextHost, containerPort: 80 }] });
  }

  function updatePublish(i: number, k: number, field: 'hostPort' | 'containerPort', value: number) {
    const c = config?.containers[i];
    if (!c) return;
    updateContainer(i, { publish: (c.publish ?? []).map((p, j) => (j === k ? { ...p, [field]: value } : p)) });
  }

  function removePublish(i: number, k: number) {
    const c = config?.containers[i];
    if (!c) return;
    updateContainer(i, { publish: (c.publish ?? []).filter((_, j) => j !== k) });
  }
</script>

<section class="containers" data-help="containers">
  <h3>{t('containers.title')}</h3>
  <p class="muted">{t('containers.intro')}</p>

  <label class="toggle">
    <input type="checkbox" checked={!!config} disabled={!editor.editable} onchange={(e) => toggle(e.currentTarget.checked)} />
    {t('containers.enable')}
  </label>

  {#if config}
    <div class="bridge">
      <label>{t('containers.subnet')}<input class="mono" value={config.subnet} disabled={!editor.editable} onchange={(e) => patch({ subnet: e.currentTarget.value.trim() })} spellcheck="false" /></label>
      <label>{t('containers.gateway')}<input class="mono" value={config.gateway} disabled={!editor.editable} onchange={(e) => patch({ gateway: e.currentTarget.value.trim() })} spellcheck="false" /></label>
    </div>

    {#if config.containers.length === 0}<p class="muted">{t('containers.none')}</p>{/if}
    {#each config.containers as container, i (i)}
      <article class="container">
        <header>
          <strong>{container.name}</strong>
          {#if container.image}<span class="image mono">{container.image}</span>{/if}
          <span class="ip mono">{container.ip}</span>
          <button class="remove" disabled={!editor.editable} onclick={() => removeContainer(i)} aria-label={t('containers.remove')} title={t('containers.remove')}>✕</button>
        </header>
        {#if editor.editable}
          <div class="grid">
            <label>{t('containers.name')}<input value={container.name} maxlength="40" onchange={(e) => updateContainer(i, { name: e.currentTarget.value.trim() })} /></label>
            <label>{t('containers.image')}<input value={container.image ?? ''} maxlength="40" onchange={(e) => updateContainer(i, { image: e.currentTarget.value.trim() })} /></label>
            <label>{t('containers.ip')}<input class="mono" value={container.ip} onchange={(e) => updateContainer(i, { ip: e.currentTarget.value.trim() })} spellcheck="false" /></label>
          </div>
          <div class="publish">
            <span class="legend">{t('containers.publish')}</span>
            {#each container.publish ?? [] as pub, k (k)}
              <div class="pub">
                <input class="mono port" inputmode="numeric" value={pub.hostPort} onchange={(e) => updatePublish(i, k, 'hostPort', Number(e.currentTarget.value))} aria-label={t('containers.hostPort')} />
                <span aria-hidden="true">→</span>
                <input class="mono port" inputmode="numeric" value={pub.containerPort} onchange={(e) => updatePublish(i, k, 'containerPort', Number(e.currentTarget.value))} aria-label={t('containers.containerPort')} />
                <button class="remove" onclick={() => removePublish(i, k)} aria-label={t('containers.remove')}>✕</button>
              </div>
            {/each}
            <button class="add" onclick={() => addPublish(i)}>{t('containers.addPublish')}</button>
          </div>
          <label class="web">{t('containers.web')}
            <textarea rows="2" value={webOf(container)} onchange={(e) => setWeb(i, e.currentTarget.value)}></textarea>
          </label>
        {:else}
          <dl>
            {#if container.publish?.length}<dt>{t('containers.publish')}</dt><dd class="mono">{container.publish.map((p) => `${p.hostPort}→${p.containerPort}`).join(', ')}</dd>{/if}
          </dl>
        {/if}
      </article>
    {/each}

    {#if editor.editable}
      <button class="add" onclick={addContainer}>{t('containers.add')}</button>
      {#if error}<p class="error" role="alert">{error}</p>{/if}
    {/if}
  {/if}
  <p class="muted hint">{t('containers.hint')}</p>
</section>

<style>
  h3 {
    margin: 10px 0 4px;
    font-size: 0.9rem;
  }
  .muted {
    color: var(--muted);
    font-size: 0.8rem;
    margin: 4px 0;
  }
  .toggle,
  .web {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.82rem;
    color: var(--text);
    margin: 6px 0;
  }
  .web {
    flex-direction: column;
    align-items: stretch;
    color: var(--muted);
  }
  .bridge,
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 6px 10px;
    margin: 8px 0;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 0.78rem;
    color: var(--muted);
  }
  input,
  textarea {
    font-size: 0.8rem;
    padding: 3px 5px;
    color: var(--text);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 4px;
    font-family: inherit;
  }
  .container {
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
  .image {
    color: var(--muted);
    font-size: 0.78rem;
  }
  .ip {
    margin-left: auto;
    font-size: 0.78rem;
  }
  .remove {
    padding: 0 6px;
  }
  header .remove {
    margin-left: 6px;
  }
  .publish {
    margin: 6px 0;
  }
  .legend {
    font-size: 0.78rem;
    color: var(--muted);
  }
  .pub {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
  }
  .port {
    width: 72px;
  }
  .add {
    margin-top: 4px;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 2px 12px;
    font-size: 0.8rem;
    margin: 4px 0 0;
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
  .error {
    color: var(--danger);
    font-size: 0.8rem;
  }
  .hint {
    font-size: 0.75rem;
    margin-top: 10px;
  }
</style>
