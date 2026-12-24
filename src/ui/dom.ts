type Kid = Node | string | null | undefined | false

/** A short way to write elements. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Record<string, unknown>> & { class?: string } = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener)
    else if (k === 'style') e.setAttribute('style', String(v))
    else if (k in e && k !== 'class') (e as unknown as Record<string, unknown>)[k] = v
    else e.setAttribute(k, String(v))
  }
  e.append(...kids.filter((k): k is Node | string => !!k))
  return e
}
export const money = (n: number) => Math.round(n).toLocaleString('en-US')
export const clock = (s: number) => { const t = Math.ceil(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` }
/** Writes text only when it changed, which is much cheaper sixty times a second. */
export function say(e: HTMLElement, text: string) { if (e.textContent !== text) e.textContent = text }
