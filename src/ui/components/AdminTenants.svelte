<script lang="ts">
  import Icon from './Icon.svelte';
  import { locale, t } from '../../i18n';

  /**
   * Zugänge für Schulen und Lehrpersonen, ohne Personendaten: nur eine Bezeichnung und ein
   * Zugangsschlüssel, der einmal angezeigt wird. Der Hauptadmin legt Schulen (und Lehrpersonen)
   * an, eine Schule ihre Lehrpersonen.
   */
  interface Tenant {
    id: string;
    label: string;
    role: 'school' | 'teacher';
    school: string | null;
    created: number;
    mfa?: boolean;
    lastLogin?: number | null;
    online?: number;
    disabled?: boolean;
    classes?: number;
    exams?: number;
  }
  /** Protokolleintrag: Zeit, Ereignis, wer es ausgelöst hat (ohne Adressen oder Geräte). */
  interface LogEntry {
    at: number;
    ev: string;
    by?: string;
    id?: string;
    label?: string;
  }
  let { call, role, notify }: { call: <T>(method: string, path: string, body?: unknown) => Promise<T>; role: 'super' | 'school'; notify: (kind: 'ok' | 'error', text: string) => void } = $props();

  let list = $state<Tenant[]>([]);
  let label = $state('');
  let kind = $state<'school' | 'teacher'>(role === 'school' ? 'teacher' : 'school');
  let school = $state('');
  let shown = $state<{ label: string; key: string } | null>(null);

  /** Offenes Protokoll eines Zugangs (Zeile aufgeklappt) bzw. aller Zugänge. */
  let logOf = $state<{ id: string; entries: LogEntry[] } | null>(null);
  let allLog = $state<LogEntry[] | null>(null);
  const when = (ms: number) => new Date(ms).toLocaleString(locale() === 'en' ? 'en-GB' : 'de-CH', { dateStyle: 'short', timeStyle: 'short' });
  const byText = (by?: string) => (!by ? '' : by === 'super' ? t('admin.tenants.bySuper') : by);
  const evText = (e: LogEntry) => t(`admin.tenants.ev.${e.ev}`) + (e.by ? ` · ${byText(e.by)}` : '');

  async function toggleLog(x: Tenant) {
    if (logOf?.id === x.id) return void (logOf = null);
    try {
      logOf = { id: x.id, entries: await call<LogEntry[]>('GET', `tenants/${x.id}/log`) };
    } catch {
      notify('error', t('admin.loadFailed'));
    }
  }
  async function toggleAllLog() {
    if (allLog) return void (allLog = null);
    try {
      allLog = await call<LogEntry[]>('GET', 'tenants/log');
    } catch {
      notify('error', t('admin.loadFailed'));
    }
  }

  /** Sperren (Anmeldung endet sofort) oder wieder freigeben; Klassen und Prüfungen bleiben. */
  async function setDisabled(x: Tenant, on: boolean) {
    if (on && !confirm(t('admin.tenants.disableConfirm', { label: x.label }))) return;
    try {
      await call('PUT', `tenants/${x.id}/disabled`, { on });
      notify('ok', t(on ? 'admin.tenants.disabledOk' : 'admin.tenants.enabledOk', { label: x.label }));
      await load();
    } catch {
      notify('error', t('admin.tenants.failed'));
    }
  }

  async function logoutAll(x: Tenant) {
    try {
      const r = await call<{ ended: number }>('POST', `tenants/${x.id}/logout`, {});
      notify('ok', t('admin.tenants.loggedOut', { label: x.label, n: r.ended }));
      await load();
    } catch {
      notify('error', t('admin.tenants.failed'));
    }
  }

  const schools = $derived(list.filter((x) => x.role === 'school'));
  const nameOf = (id: string | null) => list.find((x) => x.id === id)?.label ?? '';

  async function load() {
    list = await call<Tenant[]>('GET', 'tenants');
  }
  $effect(() => {
    void load().catch(() => notify('error', t('admin.loadFailed')));
  });

  async function create(event: SubmitEvent) {
    event.preventDefault();
    try {
      const made = await call<Tenant & { key: string }>('POST', 'tenants', { label, role: kind, ...(kind === 'teacher' && school ? { school } : {}) });
      shown = { label: made.label, key: made.key };
      label = '';
      await load();
    } catch {
      notify('error', t('admin.tenants.failed'));
    }
  }

  async function newKey(x: Tenant) {
    if (!confirm(t('admin.tenants.newKeyConfirm', { label: x.label }))) return;
    const made = await call<Tenant & { key: string }>('POST', `tenants/${x.id}/key`);
    shown = { label: made.label, key: made.key };
    await load();
  }

  /** Zwei-Faktor zurücksetzen (Handy verloren); die Person richtet ihn danach neu ein. */
  async function resetMfa(x: Tenant) {
    if (!confirm(t('admin.tenants.mfaResetConfirm', { label: x.label }))) return;
    try {
      await call('DELETE', `tenants/${x.id}/mfa`);
      notify('ok', t('admin.tenants.mfaResetOk', { label: x.label }));
      await load();
    } catch {
      notify('error', t('admin.tenants.failed'));
    }
  }

  async function rename(x: Tenant) {
    const next = prompt(t('admin.tenants.rename'), x.label);
    if (!next?.trim()) return;
    await call('PATCH', `tenants/${x.id}`, { label: next.trim() });
    await load();
  }

  async function remove(x: Tenant) {
    if (!confirm(t(x.role === 'school' ? 'admin.tenants.removeSchoolConfirm' : 'admin.tenants.removeConfirm', { label: x.label }))) return;
    await call('DELETE', `tenants/${x.id}`);
    await load();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify('ok', t('admin.tenants.copied'));
    } catch {
      /* Zwischenablage gesperrt: Schlüssel steht sichtbar da */
    }
  }
</script>

<p class="muted">{t(role === 'super' ? 'admin.tenants.hintSuper' : 'admin.tenants.hintSchool')}</p>
<form class="row create" onsubmit={create}>
  <input bind:value={label} maxlength="40" required placeholder={t('admin.tenants.labelPlaceholder')} aria-label={t('admin.tenants.label')} />
  {#if role === 'super'}
    <select bind:value={kind} aria-label={t('admin.tenants.role')}>
      <option value="school">{t('admin.tenants.school')}</option>
      <option value="teacher">{t('admin.tenants.teacher')}</option>
    </select>
    {#if kind === 'teacher'}
      <select bind:value={school} aria-label={t('admin.tenants.ofSchool')}>
        <option value="">{t('admin.tenants.noSchool')}</option>
        {#each schools as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
      </select>
    {/if}
  {/if}
  <button type="submit">{t('admin.tenants.create')}</button>
</form>
<p class="warn">{t('admin.tenants.noNames')}</p>

{#if shown}
  <div class="key" role="status">
    <p>{t('admin.tenants.keyFor', { label: shown.label })}</p>
    <code>{shown.key}</code>
    <div class="row">
      <button type="button" onclick={() => copy(shown!.key)}>{t('admin.tenants.copy')}</button>
      <button type="button" class="ghost" onclick={() => (shown = null)}>{t('admin.tenants.keyNoted')}</button>
    </div>
    <p class="muted">{t('admin.tenants.keyOnce')}</p>
  </div>
{/if}

{#if list.length === 0}
  <p class="muted">{t('admin.tenants.none')}</p>
{:else}
  <table>
    <thead><tr><th>{t('admin.tenants.label')}</th><th>{t('admin.tenants.role')}</th><th>{t('admin.tenants.ofSchool')}</th><th>{t('admin.tenants.lastLogin')}</th><th class="num">{t('admin.tenants.use')}</th><th>{t('admin.tenants.mfa')}</th><th></th></tr></thead>
    <tbody>
      {#each list as x (x.id)}
        <tr class:off={x.disabled}>
          <td>{x.label}{#if x.disabled} <span class="pill">{t('admin.tenants.disabled')}</span>{/if}</td>
          <td>{t(x.role === 'school' ? 'admin.tenants.school' : 'admin.tenants.teacher')}</td>
          <td>{nameOf(x.school)}</td>
          <td>
            {x.lastLogin ? when(x.lastLogin) : t('admin.tenants.never')}
            {#if x.online}<span class="on" title={t('admin.tenants.onlineHint')}> · {t('admin.tenants.online', { n: x.online })}</span>{/if}
          </td>
          <td class="num" title={t('admin.tenants.useHint')}>{x.classes ?? 0} / {x.exams ?? 0}</td>
          <td>{#if x.mfa}<span class="on">✓ {t('admin.tenants.mfaOn')}</span>{:else}<span class="muted">–</span>{/if}</td>
          <td class="actions">
            <button onclick={() => toggleLog(x)} aria-expanded={logOf?.id === x.id}>{t('admin.tenants.log')}</button>
            {#if x.mfa}<button onclick={() => resetMfa(x)} title={t('admin.tenants.mfaResetHint')}>{t('admin.tenants.mfaReset')}</button>{/if}
            <button onclick={() => rename(x)}>{t('admin.tenants.renameShort')}</button>
            <button onclick={() => newKey(x)} title={t('admin.tenants.newKeyHint')}><Icon name="key" size="1.1em" inline /> {t('admin.tenants.newKey')}</button>
            {#if x.online}<button onclick={() => logoutAll(x)} title={t('admin.tenants.logoutHint')}>{t('admin.tenants.logout')}</button>{/if}
            {#if x.disabled}<button onclick={() => setDisabled(x, false)}>{t('admin.tenants.enable')}</button>
            {:else}<button onclick={() => setDisabled(x, true)} title={t('admin.tenants.disableHint')}>{t('admin.tenants.disable')}</button>{/if}
            <button class="danger" onclick={() => remove(x)}>{t('admin.tenants.remove')}</button>
          </td>
        </tr>
        {#if logOf?.id === x.id}
          <tr class="log-row">
            <td colspan="7">
              {#if logOf.entries.length === 0}<p class="muted">{t('admin.tenants.logEmpty')}</p>
              {:else}
                <ul class="log">
                  {#each logOf.entries as e, i (i)}<li class:bad={e.ev === 'loginFailed' || e.ev === 'mfaFailed'}><time>{when(e.at)}</time> {evText(e)}</li>{/each}
                </ul>
              {/if}
              <p class="muted small">{t('admin.tenants.logInfo')}</p>
            </td>
          </tr>
        {/if}
      {/each}
    </tbody>
  </table>
  <p><button onclick={toggleAllLog} aria-expanded={!!allLog}>{t(allLog ? 'admin.tenants.allLogHide' : 'admin.tenants.allLog')}</button></p>
  {#if allLog}
    {#if allLog.length === 0}<p class="muted">{t('admin.tenants.logEmpty')}</p>
    {:else}
      <ul class="log all">
        {#each allLog as e, i (i)}<li class:bad={e.ev === 'loginFailed' || e.ev === 'mfaFailed'}><time>{when(e.at)}</time> <strong>{e.label}</strong> · {evText(e)}</li>{/each}
      </ul>
    {/if}
    <p class="muted small">{t('admin.tenants.logInfo')}</p>
  {/if}
{/if}

<style>
  tr.off td:first-child {
    color: var(--muted);
  }
  .pill {
    padding: 1px 7px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--danger) 15%, transparent);
    color: var(--danger);
    font-size: 0.75rem;
    font-weight: 600;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .log {
    margin: 4px 0;
    padding: 0;
    list-style: none;
    max-height: 260px;
    overflow: auto;
    font-size: 0.85rem;
  }
  .log li {
    padding: 2px 0;
  }
  .log li.bad {
    color: var(--danger);
  }
  .log time {
    display: inline-block;
    min-width: 9.5em;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .small {
    font-size: 0.78rem;
  }
  .on {
    color: #15803d;
    font-weight: 600;
  }
  .warn {
    color: #b45309;
    font-size: 0.8rem;
  }
  .create {
    padding: 14px 16px;
    margin-bottom: 6px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--a-radius);
  }
  .create input {
    flex: 1;
    min-width: 220px;
  }
  .warn {
    margin-bottom: 18px;
  }
  .key {
    margin: 0 0 18px;
    padding: 14px 16px;
    background: var(--a-live-soft);
    border: 1px solid color-mix(in srgb, var(--accent) 40%, var(--border));
    border-radius: var(--a-radius);
  }
  code {
    display: block;
    margin: 6px 0;
    font-size: 1rem;
    word-break: break-all;
    user-select: all;
  }
</style>
