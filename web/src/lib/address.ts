/** Puts a visitor's choices in the page's address, so the page can be reloaded or shared as it is. An empty choice is left out. */
export function keepInAddress(choices: Record<string, string>) {
  const url = new URL(location.href);
  for (const [name, value] of Object.entries(choices)) if (value) url.searchParams.set(name, value); else url.searchParams.delete(name);
  if (url.href !== location.href) history.replaceState(history.state, "", url);
}
