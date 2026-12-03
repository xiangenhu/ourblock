// Use the SPA's shared translation registry and language preference on public documents.
import { t, initI18n, setUiLang, currentUiLang, UI_LANGS_META } from './i18n.js';

const selector = 'h1,h2,h3,h4,p,a,button,.eyebrow,.chip,.tag,.wtag,.s,.band .b span,footer>span:not(.cta),.rung b,.rung span,.time';
const elements = [...document.querySelectorAll(selector)];
const regions = elements.filter(el =>
  !elements.some(parent => parent !== el && parent.contains(el)) &&
  !el.querySelector('a,button,input,select,textarea') &&
  /\p{L}/u.test(el.textContent)
).map(el => ({
  el,
  source: el.textContent.replace(/\s+/g, ' ').trim(),
  original: [...el.childNodes].map(node => node.cloneNode(true)),
}));
const attributes = [...document.querySelectorAll('[aria-label],[title],[alt]')].flatMap(el =>
  ['aria-label', 'title', 'alt'].filter(attr => el.hasAttribute(attr)).map(attr => ({
    el, attr, source: el.getAttribute(attr),
  }))
);
const sourceTitle = document.title;
const description = document.querySelector('meta[name="description"]');
const sourceDescription = description?.content;

const picker = document.createElement('nav');
picker.className = 'document-language';
const label = document.createElement('label');
const labelText = document.createElement('span');
const select = document.createElement('select');
for (const language of UI_LANGS_META) {
  const option = document.createElement('option');
  option.value = language.code;
  option.textContent = language.label;
  select.append(option);
}
label.append(labelText, select);
picker.append(label);
document.body.append(picker);

function translateDocument() {
  const lang = currentUiLang();
  select.value = lang;
  labelText.textContent = t('Language');
  picker.setAttribute('aria-label', t('Language'));
  for (const { el, source, original } of regions) {
    const translated = t(source);
    // Retain the original emphasis/line breaks for English and untranslated fallback.
    // Translations remain plain text: never interpret model output as HTML.
    if (translated === source) el.replaceChildren(...original.map(node => node.cloneNode(true)));
    else el.textContent = translated;
  }
  for (const { el, attr, source } of attributes) el.setAttribute(attr, t(source));
  document.title = t(sourceTitle);
  if (description) description.content = t(sourceDescription);
  for (const link of document.querySelectorAll('a[href]')) {
    const url = new URL(link.getAttribute('href'), location.href);
    if (url.origin !== location.origin || url.pathname === location.pathname && url.hash) continue;
    url.searchParams.set('lang', lang);
    link.href = url.pathname + url.search + url.hash;
  }
}

select.addEventListener('change', async () => {
  select.disabled = true;
  try {
    await setUiLang(select.value);
    const url = new URL(location.href);
    url.searchParams.set('lang', currentUiLang());
    history.replaceState(null, '', url);
    translateDocument();
  } finally {
    select.disabled = false;
  }
});

await initI18n();
translateDocument();
