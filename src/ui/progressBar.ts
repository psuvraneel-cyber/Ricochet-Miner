/** Small labelled progress bar (DOM-built), used for locked biomes and skins. */
export function createProgressBar(progress: number, label: string): HTMLDivElement {
  const wrap = document.createElement('div');
  wrap.className = 'rm-unlock-progress';
  const fill = document.createElement('span');
  fill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  const text = document.createElement('span');
  text.textContent = label;
  wrap.append(fill, text);
  return wrap;
}
