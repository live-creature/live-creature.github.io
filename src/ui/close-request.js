// Prośba o zamknięcie tego, co stoi na wierzchu: Esc, a na telefonie z Androidem gest albo przycisk „Wstecz”. Bez niej
// „Wstecz” wychodzi z całego ekranu, a u hosta zamyka pokój: przy otwartym panelu (drawer.js, E8-03) i w trakcie walki,
// w której lewy kciuk pracuje przy krawędzi telefonu (fight-ui.js, E18-04).
// Natywne <dialog> robią to same. CloseWatcher ma Chromium; gdzie go nie ma, zostaje sam Esc.

/**
 * Czeka na jedną prośbę o zamknięcie; o następną trzeba poprosić od nowa.
 * @param {() => void} onClose
 * @returns {() => void} koniec czekania
 */
export function awaitCloseRequest(onClose) {
  if (typeof globalThis.CloseWatcher === 'function') {
    const watcher = new globalThis.CloseWatcher();
    watcher.addEventListener('close', onClose);
    return () => {
      watcher.removeEventListener('close', onClose);
      watcher.destroy();
    };
  }
  const stop = () => document.removeEventListener('keydown', onKeyDown);
  const onKeyDown = (event) => {
    if (event.key !== 'Escape') return;
    // Bez tego ten sam Esc zamknąłby okno, które onClose właśnie otworzył (pytanie o wyjście z walki).
    event.preventDefault();
    stop();
    onClose();
  };
  document.addEventListener('keydown', onKeyDown);
  return stop;
}
