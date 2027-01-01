// Study only: ?lang=es swaps the texts marked with data-es. The real page ships one file per language.
if (new URLSearchParams(location.search).get('lang') === 'es') {
  document.documentElement.lang = 'es';
  for (const el of document.querySelectorAll('[data-es]')) el.innerHTML = el.dataset.es;
}
