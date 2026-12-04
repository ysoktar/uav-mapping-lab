import './style.css';
import { renderFindings } from './pages/findings';
import { renderLab } from './pages/lab';
import { renderDecide } from './pages/decide';
import { renderStudy } from './pages/study';
import { renderHow } from './pages/how';
import { renderNotes } from './pages/notes';
import { hideTip, showTip } from './ui/charts';

const ROUTES: Record<string, { title: string; render: (el: HTMLElement) => void | Promise<void> }> = {
  '': { title: 'Karşılaştırma', render: renderStudy },
  parcalar: { title: 'Parçalar', render: renderDecide },
  olcumler: { title: 'Ölçümler', render: renderFindings },
  deney: { title: 'Deney', render: renderLab },
  nasil: { title: 'Nasıl çalışır', render: renderHow },
  notlar: { title: 'Notlar', render: renderNotes },
};

const nav = document.getElementById('nav')!;
nav.innerHTML = Object.entries(ROUTES).map(([k, r]) => `<a href="#/${k}" data-r="${k}">${r.title}</a>`).join('');

function route() {
  let key = location.hash.replace(/^#\/?/, '').split('?')[0];
  if (key === 'donanim') key = 'parcalar';
  if (key === 'karsilastirma') key = 'olcumler';
  const r = ROUTES[key] ?? ROUTES[''];
  nav.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.r === (ROUTES[key] ? key : '')));
  const main = document.getElementById('app')!;
  const page = document.createElement('div');
  page.className = 'page';
  main.replaceChildren(page);
  hideTip();
  document.title = `${r.title} · UAV Mapping Lab`;
  window.scrollTo(0, 0);
  void r.render(page);
}

window.addEventListener('hashchange', route);

// Terim açıklamaları: altı çizili terimin üzerine gelince veya dokununca
const termOf = (e: Event) => (e.target as Element | null)?.closest?.('.term') as HTMLElement | null;
document.addEventListener('mouseover', (e) => { const t = termOf(e); if (t) showTip(e as MouseEvent, t.dataset.tip!); });
document.addEventListener('mouseout', (e) => { if (termOf(e)) hideTip(); });
document.addEventListener('click', (e) => { const t = termOf(e); if (t) { e.preventDefault(); showTip(e as MouseEvent, t.dataset.tip!); } });
// sayfa içi bağlantılar (#bolum): hash yönlendirmesini bozmadan kaydır
document.addEventListener('click', (e) => {
  const a = (e.target as Element | null)?.closest?.('a[href^="#"]') as HTMLAnchorElement | null;
  const h = a?.getAttribute('href');
  if (!a || !h || h.startsWith('#/') || h === '#') return;
  e.preventDefault();
  document.getElementById(h.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
route();

const themeBtn = document.getElementById('theme')!;
const applyTheme = (t: string | null) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
applyTheme(localStorage.getItem('uml.theme'));
themeBtn.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const t = dark ? 'light' : 'dark';
  localStorage.setItem('uml.theme', t); applyTheme(t);
});

// CI kıyaslama betiği (scripts/bench.mjs) bu giriş noktasını kullanır.
import('./lab/bench').then((m) => { (window as unknown as { umlBench: typeof m.runBench }).umlBench = m.runBench; });
