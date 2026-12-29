<script lang="ts">
  import { decodeFrame, parseHex, readCapture, type Dissection } from '../../core';
  import { t } from '../../i18n';
  import { encapsulationView, hexView, markBytes, osiLayersView } from '../aufbau';
  import { pickBinaryFile } from '../actions';
  import { ui } from '../state/ui.svelte';
  import Modal from './Modal.svelte';
  import Tree from './Tree.svelte';

  /**
   * Rohe Bytes zerlegen: einen Hex-Block einfügen oder einen Mitschnitt (pcap/pcapng)
   * öffnen. Jeder Rahmen wird nach OSI-Schichten gezeigt wie in der Paketansicht; ein
   * Klick auf ein Feld markiert seine Bytes. Nichts verlässt den Browser.
   */
  let { onclose }: { onclose: () => void } = $props();

  let input = $state('');
  let frames = $state<Dissection[]>([]);
  let index = $state(0);
  let error = $state<string | null>(null);

  const current = $derived(frames[index]);
  const osi = $derived(current ? osiLayersView(current, t, { showEmpty: false, formats: ui.has('tool.frame') }) : null);
  const encap = $derived(current && ui.has('tool.frame') ? encapsulationView(current, t) : null);
  const hex = $derived(current && current.bytes.length > 0 ? hexView(current.bytes, t('wire.hex')) : null);

  function fromHex() {
    const bytes = parseHex(input);
    if (bytes.length === 0) {
      error = t('dissect.empty');
      frames = [];
      return;
    }
    error = null;
    frames = [decodeFrame(bytes)];
    index = 0;
  }

  async function fromFile() {
    const file = await pickBinaryFile('.pcap,.pcapng,.cap');
    if (!file) return;
    const capture = readCapture(file.bytes);
    if (capture.length === 0) {
      error = t('dissect.noFrames');
      frames = [];
      return;
    }
    error = null;
    frames = capture.map((c) => decodeFrame(c.bytes, c.linkType));
    index = 0;
  }

  let root: HTMLElement | undefined = $state();
  let active: HTMLElement | null = null;
  function mark(e: Event) {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-start]');
    if (!target || !root || !root.contains(target)) return;
    active?.classList.remove('on');
    active = target;
    target.classList.add('on');
    markBytes(root, Number(target.dataset.start), Number(target.dataset.len));
  }
  $effect(() => {
    void index;
    active = null;
    if (root) markBytes(root, 0, 0);
  });
</script>

<Modal title={t('dissect.title')} {onclose} width={760}>
  <p class="hint">{t('dissect.hint')}</p>
  <textarea bind:value={input} rows="3" placeholder={t('dissect.placeholder')} spellcheck="false"></textarea>
  <div class="buttons">
    <button onclick={fromHex}>{t('dissect.decode')}</button>
    <button onclick={fromFile}>{t('dissect.open')}</button>
  </div>
  {#if error}<p class="error" role="alert">{error}</p>{/if}

  {#if frames.length > 1}
    <label class="pick">
      {t('dissect.frame')}
      <select bind:value={index}>
        {#each frames as f, i (i)}<option value={i}>{i + 1}: {f.layers.map((l) => l.protocol).join(' / ')}</option>{/each}
      </select>
      <span class="muted">{t('dissect.count', { n: frames.length })}</span>
    </label>
  {/if}

  {#if current}
    <div class="result" bind:this={root} onmouseover={mark} onfocusin={mark} onclick={mark} role="presentation">
      <p class="muted">{t('wire.size', { n: current.bytes.length })}</p>
      {#if osi}<Tree node={osi} />{/if}
      {#if encap}
        <details class="encap" open>
          <summary>{t('fmt.encap.title')}</summary>
          <Tree node={encap} />
        </details>
      {/if}
      {#if hex}
        <h4>{t('wire.hex')}</h4>
        <Tree node={hex} />
      {/if}
    </div>
  {/if}
</Modal>

<style>
  .hint {
    margin: 0 0 8px;
    color: var(--muted);
    font-size: 0.85rem;
  }
  textarea {
    width: 100%;
    font-family: var(--mono, monospace);
    font-size: 0.8rem;
    resize: vertical;
  }
  .buttons {
    display: flex;
    gap: 8px;
    margin: 8px 0;
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 8px 0;
    font-size: 0.85rem;
  }
  .pick select {
    flex: 1;
    min-width: 0;
  }
  .error {
    color: var(--error, crimson);
    font-size: 0.85rem;
  }
  .result {
    margin-top: 8px;
    max-height: 52vh;
    overflow-y: auto;
    border-top: 1px solid var(--border);
    padding-top: 8px;
    font-size: 0.8rem;
  }
  .muted {
    color: var(--muted);
  }
  h4 {
    margin: 10px 0 4px;
    font-size: 0.8rem;
  }
  .encap {
    margin: 8px 0 4px;
  }
  .encap > summary {
    cursor: pointer;
    font-weight: 600;
    margin-bottom: 4px;
  }
</style>
