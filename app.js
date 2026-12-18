const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('#nav');
function closeMenu() { toggle.setAttribute('aria-expanded', 'false'); nav.classList.remove('open'); }
toggle.addEventListener('click', () => { const open = toggle.getAttribute('aria-expanded') !== 'true'; toggle.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); });
nav.addEventListener('click', e => { if (e.target.closest('a')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { closeMenu(); toggle.focus(); } });
document.addEventListener('click', e => { if (!nav.contains(e.target) && !toggle.contains(e.target)) closeMenu(); });
document.querySelectorAll('.choose').forEach(button => button.addEventListener('click', () => { document.querySelector('#service').value = button.dataset.service; document.querySelector('#result').hidden = true; document.querySelector('#status').textContent = ''; if (window.selectConcept) window.selectConcept(button.dataset.concept || ''); document.querySelector('#contact').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'}); }));
const form = document.querySelector('#brief-form');
const output = document.querySelector('#output');
const status = document.querySelector('#status');
const send = document.querySelector('#send');
const telegram = document.querySelector('#telegram');
form.addEventListener('submit', e => {
  e.preventDefault();
  const data = new FormData(form);
  const name = String(data.get('name')).trim();
  const details = String(data.get('details')).trim();
  if (!name || !details) { status.textContent = (window.tr || (t=>t))('Заполните имя и описание задачи.'); return; }
  const budget = window.VEVIVO_PROJECT?.budgetValue(data.get('budget'),data.get('custom_budget')) ?? data.get('budget');
  const t=window.tr||((s)=>s);const service=form.elements.service.selectedOptions[0]?.textContent||data.get('service');
  const displayBudget=data.get('budget')==='custom'?String(budget).replace(/ сум$/,document.documentElement.lang==='en'?' UZS':document.documentElement.lang==='uz'?" so'm":' сум'):form.elements.budget.selectedOptions[0]?.textContent;
  const fields = [
    `${t("Здравствуйте! Меня зовут")} ${name}.`,
    `${t("Формат")}: ${service}.`,
    data.get('concept') && `${t("Эскиз")}: ${t(({cafe:'MOKA - кофейня',studio:'MONO - портфолио',product:'FORME - продукт'})[data.get('concept')] || '')}.`,
    budget && `${t("Бюджет")}: ${displayBudget}.`,
    String(data.get('deadline') || '').trim() && `${t("Желаемый срок")}: ${String(data.get('deadline')).trim()}.`,
    `${t("Задача")}: ${details}`
  ];
  output.value = fields.filter(Boolean).join('\n');
  document.querySelector('#result').hidden = false;
  telegram.hidden=true;telegram.removeAttribute('href');
  const username = window.VEVIVO_CONFIG?.telegram?.trim().replace(/^@/, '');
  if (username && /^[a-zA-Z0-9_]{5,32}$/.test(username)) {
    telegram.href = `https://t.me/${username}?text=${encodeURIComponent(output.value)}`;
    telegram.hidden = false;
  }
  status.textContent = (window.tr || (t=>t))('Заявка подготовлена, но ещё не отправлена.');
});
form.addEventListener('input', e => { if (e.target !== output) { document.querySelector('#result').hidden = true; if(send)send.hidden = true; telegram.hidden = true; status.textContent = ''; } });
document.querySelector('#copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(output.value); status.textContent = (window.tr || (t=>t))('Заявка скопирована.'); }
  catch { output.focus(); output.select(); try { if (!document.execCommand('copy')) throw Error(); status.textContent = (window.tr || (t=>t))('Заявка скопирована.'); } catch { status.textContent = (window.tr || (t=>t))('Текст выделен. Скопируйте его вручную.'); } }
});
