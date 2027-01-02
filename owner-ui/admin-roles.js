// One guided form for every role. It only fills the existing permission switches: the server rules do not change.
(() => {
  const form = $('[data-staff-account-form]'), extra = $('[data-global-delivery-permission]'), cards = $('[data-role-cards]'), powers = $('[data-role-powers]');
  if (!form || !extra || !cards) return;
  const field = name => form.elements.namedItem(name), global = name => extra.elements.namedItem(name);
  const onMain = () => typeof adminCircleId !== 'string' || adminCircleId === 'main';
  const hint = $('[data-role-hint]'), save = $('[data-role-save]'), createKey = $('[data-staff-password]'), viewKey = $('[data-staff-reveal]');
  const presets = {
    admin: { powers: staffPermissions, daily: 50, weekly: 200, enabled: true, managePrizes: true },
    leader: { powers: ['can_assign', 'can_events', 'can_access'], daily: 5, weekly: 20, enabled: false, managePrizes: false },
  };
  const account = () => staffState.accounts.find(entry => entry.member_id === $('[data-staff-member]').value);
  const roleOf = entry => !entry ? '' : entry.can_admin_prizes ? 'admin' : 'leader';
  const roleNames = { admin: 'Administrador 2', leader: 'Sublíder' };
  let role = '';
  // The gift permissions sit right below the role and are saved with the same button.
  extra.querySelector('button[type="submit"]').hidden = true;
  function show() {
    const entry = account(), chosen = Boolean($('[data-staff-member]').value);
    cards.hidden = !chosen; powers.hidden = !chosen || !role; save.hidden = !chosen || !role || !onMain();
    extra.hidden = !chosen || role !== 'admin' || !onMain();
    for (const card of $$('[data-role]')) card.setAttribute('aria-pressed', String(card.dataset.role === role));
    createKey.hidden = !entry || entry.delegated || !onMain(); viewKey.hidden = !entry?.hasPassword || !onMain();
    createKey.textContent = entry?.hasPassword ? 'Cambiar su clave' : 'Crear su clave de acceso';
    hint.textContent = !chosen ? 'Busca a la persona y después elige su rol: Administrador 2, Sublíder o Líder de otro círculo.'
      : !role ? 'Elige qué rol tendrá.'
      : !entry ? `Guarda el rol y después crea su clave de acceso.`
      : !entry.hasPassword ? 'El rol ya está guardado. Falta crear su clave de acceso.'
      : `Rol actual: ${roleNames[roleOf(entry)]}. Ya tiene clave de acceso.`;
  }
  function apply(next) {
    const preset = presets[next], entry = account();
    role = next;
    for (const name of staffPermissions) field(name).checked = preset.powers.includes(name);
    field('enabled').checked = true;
    field('dailyLimit').value = preset.daily; field('weeklyLimit').value = preset.weekly;
    global('enabled').checked = preset.enabled; global('managePrizes').checked = preset.managePrizes;
    if (next === 'admin') {
      global('unlimited').checked = Boolean(entry?.globalUnlimited);
      global('dailyLimit').value = entry?.globalDailyLimit ?? preset.daily; global('weeklyLimit').value = entry?.globalWeeklyLimit ?? preset.weekly;
    } else global('unlimited').checked = false;
    updateGlobalDeliveryLimits();
    show();
  }
  const previousFill = fillStaffEditor;
  fillStaffEditor = function () { previousFill(); role = roleOf(account()); show(); };
  const previousRender = renderStaff;
  renderStaff = function () { previousRender(); show(); };
  cards.addEventListener('click', event => {
    const card = event.target.closest('[data-role]');
    if (!card) return;
    if (card.dataset.role === role && account()) return;
    apply(card.dataset.role);
  });
  // Called by the account form after the base permissions are stored.
  saveRolePermissions = async memberId => {
    const entry = account();
    if (role !== 'admin' && !entry?.can_send_all) return;
    await staffApi('global-save', { memberId, enabled: global('enabled').checked, managePrizes: global('managePrizes').checked, unlimited: global('unlimited').checked,
      dailyLimit: Number(global('dailyLimit').value), weeklyLimit: Number(global('weeklyLimit').value) });
  };
  $('[data-staff-member]').addEventListener('change', () => { role = roleOf(account()); show(); });
  show();
})();
