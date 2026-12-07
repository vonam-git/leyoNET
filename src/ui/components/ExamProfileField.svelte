<script lang="ts">
  import { t } from '../../i18n';
  import { PROFILE_LEVELS, type ProfileLevel } from '../features';

  /**
   * Funktionsprofil der Lernenden während einer Prüfung: automatisch (passend zur Musterlösung),
   * ein festes Profil 1–5 oder das eigene Profil der Lernenden. Während der Prüfung lässt es sich
   * nicht ändern; danach gilt wieder das eigene.
   */
  let {
    value = $bindable(),
    auto = null,
  }: {
    /** 'auto', 'own' oder '1'…'5'. */
    value: string;
    /** Profil, das «automatisch» ergibt; null = keine Automatik (z.B. hochgeladene Prüfung). */
    auto?: ProfileLevel | null;
  } = $props();
</script>

<label title={t('examProfile.hint')}>
  {t('examProfile.label')}
  <select bind:value>
    {#if auto}<option value="auto">{t('examProfile.auto', { name: `${auto} ${t(`profile.${auto}`)}` })}</option>{/if}
    {#each PROFILE_LEVELS as level (level)}<option value={String(level)}>{level} {t(`profile.${level}`)}</option>{/each}
    <option value="own">{t('examProfile.own')}</option>
  </select>
</label>
