<script lang="ts">
  import { issueCertificate, revokeCertificate, setCertAuthority, type Device } from '../../core';
  import { t } from '../../i18n';
  import { editor } from '../state/editor.svelte';

  /**
   * Zertifizierungsstelle (CA) auf einem Server: selbstsignierte Wurzel, Zertifikate ausstellen und
   * widerrufen. Die CA beantwortet Statusabfragen (OCSP) über das Netz.
   */
  let { device }: { device: Device } = $props();

  const ca = $derived(device.ca);
  const locked = $derived(editor.viewOnly);
  let error = $state<string | null>(null);
  let draft = $state({ subject: '', days: 365, installOn: '' });

  // Rechner, auf denen sich ein Server-Zertifikat installieren lässt (TLS-Dienste).
  const targets = $derived(editor.topology.devices.filter((d) => ['pc', 'notebook', 'server'].includes(d.type)));

  function run(result: { ok: true; value: unknown } | { ok: false; error: { code: string; params?: Record<string, string | number> } }): boolean {
    if (!result.ok) {
      error = t(`error.${result.error.code}`, result.error.params);
      return false;
    }
    error = null;
    editor.applyConfig(result.value as never);
    return true;
  }

  function toggle(on: boolean) {
    run(setCertAuthority(editor.topology, device.id, on));
  }

  function issue(event: SubmitEvent) {
    event.preventDefault();
    const subject = draft.subject.trim();
    if (!subject) return;
    if (run(issueCertificate(editor.topology, device.id, subject, Number(draft.days) || 0, draft.installOn || undefined))) draft = { subject: '', days: 365, installOn: '' };
  }

  function revoke(serial: string, on: boolean) {
    run(revokeCertificate(editor.topology, device.id, serial, on));
  }
</script>

<section class="ca">
  <label class="toggle">
    <input type="checkbox" checked={!!ca} disabled={locked} onchange={(e) => toggle(e.currentTarget.checked)} />
    {t('ca.enable')}
  </label>

  {#if ca}
    <p class="hint">{t('ca.hint')}</p>
    <p class="root">{t('ca.root')}: <span class="mono">{ca.root.subject}</span> · {t('ca.validUntil', { date: ca.root.notAfter })}</p>

    <h4>{t('ca.issued')}</h4>
    {#if ca.issued.length === 0}<p class="hint">{t('ca.none')}</p>{/if}
    <ul class="certs">
      {#each ca.issued as item (item.cert.serial)}
        <li class:revoked={item.revoked}>
          <span class="serial">#{item.cert.serial}</span>
          <span class="mono subject">{item.cert.subject}</span>
          <span class="valid">{item.cert.notBefore} … {item.cert.notAfter}</span>
          {#if item.revoked}<span class="badge">{t('ca.revoked')}</span>{/if}
          {#if !locked}
            <button type="button" class="act" onclick={() => revoke(item.cert.serial, !item.revoked)}>
              {item.revoked ? t('ca.reinstate') : t('ca.revoke')}
            </button>
          {/if}
        </li>
      {/each}
    </ul>

    {#if !locked}
      <form class="issue" onsubmit={issue}>
        <input placeholder={t('ca.subject')} bind:value={draft.subject} maxlength="60" spellcheck="false" autocomplete="off" />
        <label class="days">{t('ca.days')} <input type="number" min="1" max="3650" bind:value={draft.days} /></label>
        <label class="install">{t('ca.installOn')}
          <select bind:value={draft.installOn}>
            <option value="">{t('ca.installNone')}</option>
            {#each targets as target (target.id)}<option value={target.id}>{target.name}</option>{/each}
          </select>
        </label>
        <button type="submit" disabled={!draft.subject.trim()}>{t('ca.issueBtn')}</button>
      </form>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
  {/if}
</section>

<style>
  .ca {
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
  .root {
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
  .certs {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }
  .certs li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 0.8rem;
  }
  .certs li.revoked .subject {
    text-decoration: line-through;
    color: var(--muted);
  }
  .serial {
    color: var(--muted);
  }
  .valid {
    color: var(--muted);
    font-size: 0.75rem;
  }
  .badge {
    color: var(--danger);
    font-weight: 600;
  }
  .act {
    margin-left: auto;
    font: inherit;
    font-size: 0.75rem;
  }
  .issue {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .issue > input {
    font: inherit;
    width: 11rem;
  }
  .days {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8rem;
  }
  .days input {
    width: 5rem;
    font: inherit;
  }
  .err {
    margin: 0;
    color: var(--danger);
    font-size: 0.8rem;
  }
</style>
