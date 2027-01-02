// Day and month saved by each member. Gifts are always reviewed and sent by a person.
(() => {
  const section = $('[data-rewards-subsection="birthdays"]'), home = $('[data-home-birthdays]'), dashboard = $('[data-dashboard]');
  const status = $('[data-birthday-status]'), rows = $('[data-birthday-rows]'), search = $('[data-birthday-search]'), missing = $('[data-birthday-missing]');
  const months = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  let revision = 0, data = null, busy = false;
  const active = () => !dashboard.hidden;
  const when = days => days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : `En ${days} días`;
  const gift = entry => `<button class="mini-button" type="button" data-birthday-gift="${escapeHtml(entry.memberId)}">Enviar regalo</button>`;
  function render() {
    const query = adminSearchKey(search.value), entries = (data?.entries || []).filter(entry => adminSearchKey(entry.nick).includes(query));
    rows.innerHTML = entries.map(entry => `<tr${entry.daysLeft === 0 ? ' class="is-today"' : ''}><td>${escapeHtml(entry.nick)}</td><td>${entry.day} de ${months[entry.month - 1]}</td><td>${when(entry.daysLeft)}</td><td>${gift(entry)}<button class="mini-button" type="button" data-birthday-clear="${escapeHtml(entry.memberId)}">Corregir</button></td></tr>`).join('')
      || `<tr><td colspan="4">${query ? 'Nadie coincide con esa búsqueda.' : 'Todavía nadie guardó su cumpleaños.'}</td></tr>`;
    const without = data?.missing || [];
    missing.textContent = without.length ? `Faltan ${without.length}: ${without.map(entry => entry.nick).join(', ')}` : data ? 'Todos guardaron su cumpleaños.' : '';
    const soon = (data?.entries || []).filter(entry => entry.daysLeft <= 7);
    home.hidden = !soon.length;
    home.innerHTML = soon.length ? `<h3>Cumpleaños de esta semana</h3><ul>${soon.slice(0, 6).map(entry => `<li><span><strong>${escapeHtml(entry.nick)}</strong> ${when(entry.daysLeft).toLowerCase()}</span>${gift(entry)}</li>`).join('')}</ul>${soon.length > 6 ? '<button class="ghost-button" type="button" data-admin-open="birthdays">Ver todos</button>' : ''}` : '';
  }
  async function load() {
    if (!active()) return;
    const version = ++revision;
    try {
      const result = await api('/api/admin/rewards/birthday-list', { method: 'POST', body: '{}' });
      if (version !== revision || !active()) return;
      data = result; status.textContent = ''; render();
    } catch (error) { if (version === revision && active()) status.textContent = error.message; }
  }
  function reset() { revision++; data = null; search.value = ''; status.textContent = ''; render(); rows.innerHTML = ''; }
  section.addEventListener('toggle', () => { if (section.open) load(); });
  search.addEventListener('input', render);
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-birthday-gift],[data-birthday-clear]');
    if (!button || busy || !active()) return;
    if (button.dataset.birthdayGift) {
      const id = button.dataset.birthdayGift;
      await showMemberProfile(id, button);
      if ($('[data-profile-dialog]').open && memberProfileData?.member.id === id) selectProfileTab('assign');
      return;
    }
    const entry = data?.entries.find(item => item.memberId === button.dataset.birthdayClear);
    if (!entry || !confirm(`¿Borrar el cumpleaños de ${entry.nick}?\n\nPodrá escribirlo otra vez desde «Mi cuenta».`)) return;
    busy = true; button.disabled = true;
    try {
      await api('/api/admin/rewards/birthday-clear', { method: 'POST', body: JSON.stringify({ memberId: entry.memberId, confirmed: true }) });
      await load(); status.textContent = `${entry.nick} ya puede escribir su fecha de nuevo.`;
    } catch (error) { status.textContent = error.message; button.disabled = false; }
    finally { busy = false; }
  });
  $('[data-admin-circle-select]')?.addEventListener('change', reset);
  if (typeof window !== 'undefined') window.addEventListener('mazino-owner-session-cleared', reset);
  new MutationObserver(() => { if (dashboard.hidden) reset(); else load(); }).observe(dashboard, { attributes: true, attributeFilter: ['hidden'] });
  staffActionNames.birthday_cleared = 'Cumpleaños borrado para corregirlo';
  if (active()) load();
})();
