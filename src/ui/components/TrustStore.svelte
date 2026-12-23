<script lang="ts">
  import { setCaTrust, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Trust Store eines Geräts: welchen Zertifizierungsstellen (CAs) es vertraut. Nur einer vertrauten
   * CA glaubt der Browser bei HTTPS; sonst zeigt er eine Warnung.
   */
  let { device }: { device: Device } = $props();

  const locked = $derived(editor.viewOnly);
  let error = $state<string | null>(null);

  // Alle CAs im Netz (Name der Wurzel).
  const authorities = $derived(
    editor.topology.devices.filter((d) => d.ca).map((d) => ({ device: d.name, name: d.ca!.root.subject })),
  );
  const trusted = $derived(new Set(device.trustedCas ?? []));

  function toggle(caName: string, on: boolean) {
    const result = setCaTrust(editor.topology, device.id, caName, on);
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return;
    }
    error = null;
    editor.applyConfig(result.value);
  }
</script>

<section class="trust">
  <p class="hint">{t('trust.hint')}</p>

  {#if device.serverCert}
    <p class="own">{t('trust.own')}: <span class="mono">{device.serverCert.subject}</span> ({t('trust.issuedBy', { issuer: device.serverCert.issuer })})</p>
  {/if}

  <h4>{t('trust.cas')}</h4>
  {#if authorities.length === 0}<p class="hint">{t('trust.none')}</p>{/if}
  <ul class="cas">
    {#each authorities as ca (ca.name)}
      <li>
        <label>
          <input type="checkbox" checked={trusted.has(ca.name)} disabled={locked} onchange={(e) => toggle(ca.name, e.currentTarget.checked)} />
          <span class="mono">{ca.name}</span>
          <span class="on">({ca.device})</span>
        </label>
      </li>
    {/each}
  </ul>
  {#if error}<p class="err" role="alert">{error}</p>{/if}
</section>

<style>
  .trust {
    display: grid;
    gap: 8px;
  }
  .hint {
    margin: 0;
    font-size: 0.78rem;
    color: var(--muted);
  }
  .own {
    margin: 0;
    font-size: 0.8rem;
  }
  h4 {
    margin: 4px 0 0;
    font-size: 0.85rem;
  }
  .mono {
    font-family: var(--mono, monospace);
  }
  .cas {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .cas label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.82rem;
  }
  .on {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .err {
    margin: 0;
    color: var(--danger);
    font-size: 0.8rem;
  }
</style>
