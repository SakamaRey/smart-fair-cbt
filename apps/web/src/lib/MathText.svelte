<script lang="ts">
  import katex from 'katex';
  import 'katex/dist/katex.min.css';

  let { text }: { text: string } = $props();

  // Rumus hanya bila "$...$" menempel pada isinya, supaya harga seperti "$5 dan $10" tetap teks.
  // split() dengan grup menghasilkan: teks, rumus, teks, rumus, ...
  const parts = $derived(text.split(/\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/));
</script>

<!-- Hanya keluaran KaTeX yang dipasang sebagai HTML; teks biasa selalu di-escape Svelte. -->
<span class="whitespace-pre-wrap break-words">{#each parts as part, i}{#if i % 2}{@html katex.renderToString(part, { throwOnError: false })}{:else}{part}{/if}{/each}</span>

<style>
  /* Rumus panjang digeser di tempatnya, tidak melebarkan seluruh halaman HP. */
  span :global(.katex) { display: inline-block; max-width: 100%; overflow-x: auto; overflow-y: hidden; vertical-align: middle; }
</style>
