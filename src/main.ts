import './style.css';
import { renderHome, renderMethods, renderDatasets, renderMetrics } from './pages/static';
import { renderLab } from './pages/lab';
import { renderArchive } from './pages/archive';
import { renderHardware } from './pages/hardware';
import { renderCalc } from './pages/calc';
import { hideTip } from './ui/charts';

const ROUTES: Record<string, { title: string; render: (el: HTMLElement) => void | Promise<void> }> = {
  '': { title: 'Genel bakış', render: renderHome },
  lab: { title: 'Laboratuvar', render: renderLab },
  arsiv: { title: 'Deney arşivi', render: renderArchive },
  yontemler: { title: 'Yöntemler', render: renderMethods },
  olcutler: { title: 'Kalite ölçütleri', render: renderMetrics },
  veri: { title: 'Veri setleri', render: renderDatasets },
  donanim: { title: 'Donanım ve maliyet', render: renderHardware },
  hesap: { title: 'Uçuş hesaplayıcı', render: renderCalc },
};

const nav = document.getElementById('nav')!;
nav.innerHTML = Object.entries(ROUTES).map(([k, r]) => `<a href="#/${k}" data-r="${k}">${r.title}</a>`).join('');

function route() {
  const key = location.hash.replace(/^#\/?/, '').split('?')[0];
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
