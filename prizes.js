let rewardSession = null;
let rewardOwner = "";
let rewardSelf = false;
let rewardApi = "";
let rewardEvents = [];
let rewardBusy = false;
let rewardClockOffset = 0;
let rewardDialogRevision = 0;
let rewardPublicRevision = 0;
let rewardPublicBusy = false;
const rewardDialog = document.querySelector("[data-prize-dialog]");
let rewardImageClient = null;
let rewardConfiguredImageScope = '';
let memberPrizeAlert = null, prizeAlertRevision = 0;
const prizeImageScope = () => `${typeof spaceStorageKey === 'function' ? spaceStorageKey('coupon-images') : 'main'}|${rewardApi}`;
const prizeImageContext = () => rewardSession ? `${prizeImageScope()}|${rewardSession.token}` : null;
function renderMemberPrizeAlert() {
  const own = memberPrizeAlert?.token===rewardSession?.token &&
    memberPrizeAlert?.scope===prizeImageScope() && rewardSession?.expiresAt>Date.now() ? memberPrizeAlert.memberId : null;
  for (const card of document.querySelectorAll?.('.member-card[data-member-id], .elite-card') || []) {
    const trigger=card.querySelector('[data-prize-open]'), badge=card.querySelector('[data-member-prize-alert]');
    const pending=Boolean(own && trigger?.dataset.prizeOpen===own);
    card.classList.toggle('has-member-prize-alert',pending);
    if (!pending) badge?.remove();
    else if (!badge) {
      const label=document.createElement('span');
      label.dataset.memberPrizeAlert='';
      label.textContent='Premio por reclamar';
      trigger.after(label);
    }
  }
  const mine=document.querySelector('[data-my-prizes-label]');
  if (mine) mine.textContent=own ? 'Mi cuenta · premio por reclamar' : 'Mi cuenta';
}
function setMemberPrizeAlert(pending) {
  prizeAlertRevision++;
  memberPrizeAlert=pending && rewardSession ? {
    token:rewardSession.token,scope:prizeImageScope(),memberId:rewardSession.member.id,
  } : null;
  renderMemberPrizeAlert();
}
async function refreshMemberPrizeAlert() {
  if (!rewardSession || rewardSession.expiresAt<=Date.now()) {setMemberPrizeAlert(false);return;}
  const scope=prizeImageScope(), token=rewardSession.token, revision=++prizeAlertRevision;
  try {
    const result=await prizeRequest('me?view=prize-alert');
    if (revision===prizeAlertRevision && scope===prizeImageScope() && token===rewardSession?.token)
      setMemberPrizeAlert(result.pending===true);
  } catch { /* The existing session handler clears the marker when authorization expires. */ }
}
if (typeof MutationObserver==='function') {
  const observer=new MutationObserver(renderMemberPrizeAlert);
  for (const selector of ['[data-members]','[data-elite]']) {
    const list=document.querySelector(selector);
    if (list) observer.observe(list,{childList:true});
  }
}
function resetPrizeImages() { rewardImageClient?.reset(); if (typeof CouponImages !== 'undefined') CouponImages.close(); }
function prizeImageMarkup(prize) {
  return typeof CouponImages === 'undefined' || prize.hasImage === false ? '' : CouponImages.slot(prize.batchId, prize.imageVersion);
}
function hydratePrizeImages() {
  if (typeof CouponImages === 'undefined' || !rewardSession) return;
  if (!rewardImageClient) rewardImageClient = CouponImages.createClient({ context: prizeImageContext, request: batchIds => prizeRequest('prize-images', { batchIds }) });
  rewardImageClient.hydrate(rewardDialog);
}

function saveRewardSession() {
  try {
    if (rewardSession) sessionStorage.setItem(typeof spaceStorageKey==='function'?spaceStorageKey("mazino-prizes-session"):"mazino-prizes-session", JSON.stringify(rewardSession));
    else sessionStorage.removeItem(typeof spaceStorageKey==='function'?spaceStorageKey("mazino-prizes-session"):"mazino-prizes-session");
  } catch { /* Login also works when browser storage is unavailable. */ }
}

function renderRewardIdentity() {
  if (!rewardSession) {resetPrizeImages();setMemberPrizeAlert(false);}
  rewardDialog.classList?.toggle("has-session", Boolean(rewardSession));
  rewardDialog.querySelector("[data-prize-login]").hidden = Boolean(rewardSession);
  rewardDialog.querySelector("[data-prize-logout]").hidden = !rewardSession;
  rewardDialog.querySelector("[data-prize-identity]").textContent = rewardSession ? `Sesión: ${rewardSession.member.nick}` : "";
  if (!rewardSession) rewardDialog.querySelector("[data-personal-prizes]").innerHTML = "";
  if (!rewardSession) rewardDialog.querySelector('[data-personal-donations]').innerHTML = '';
  if (!rewardSession) clearMemberAccount();
  refreshPrizeDonationPreview();
  if (typeof refreshMemberAccess === 'function') refreshMemberAccess();
}
function refreshPrizeDonationPreview() {
  const container = rewardDialog.querySelector('[data-prize-donation-preview]');
  container.hidden = !rewardDialog.open || !!rewardSession || rewardSelf;
  if (container.hidden) { container.innerHTML = ''; return; }
  const row = typeof publicDonationFor === 'function' ? publicDonationFor(rewardOwner) : null;
  const content = !row ? '<p class="muted">Consultando total registrado...</p>' : row.total == null ? '<p class="muted">Sin donaciones registradas para este integrante.</p>'
    : `<p>Total donado registrado: <strong>${Number(row.total).toLocaleString('es-PE')} Rcoin</strong></p><p class="muted">Fecha: <time datetime="${escapeHtml(row.readingOn)}">${escapeHtml(String(row.readingOn).split('-').reverse().join('/'))}</time></p>`;
  if (container.innerHTML !== content) container.innerHTML = content;
}

async function prizeRequest(path, body) {
  if (!rewardApi) throw new Error("Los premios aún no están disponibles.");
  const requestToken = rewardSession?.token;
  const requestScope = prizeImageScope();
  let response;
  try { response = await fetch(typeof spaceApiUrl==='function'?spaceApiUrl(`${rewardApi}/api/${path}`):`${rewardApi}/api/${path}`, {
    method: body === undefined ? "GET" : "POST", cache: "no-store",
    headers: { "Content-Type": "application/json", ...(rewardSession ? { Authorization: `Bearer ${rewardSession.token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }); } catch { throw new Error("No hay conexión con el servidor de premios. Revisa tu internet e inténtalo otra vez."); }
  const result = await response.json().catch(() => ({}));
  if (response.status === 401 && requestToken === rewardSession?.token && requestScope === prizeImageScope()) { rewardSession = null; resetPrizeImages(); saveRewardSession(); renderRewardIdentity(); }
  if (!response.ok) throw Object.assign(new Error(result.error || "No se pudo conectar con los premios."), { status: response.status, eventOutcome: result.eventOutcome });
  return result;
}

function configurePrizes(settings) {
  const previousToken=rewardSession?.token;
  const configured = String(settings.rewardsServiceUrl || "");
  const value = configured === "https://mazino-premios.amused-field-8941.chatgpt.site" ? "https://mazino-premios.tellusengineer.chatgpt.site" : configured;
  rewardApi = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(value) ? value : "";
  const scope = prizeImageScope();
  if (rewardConfiguredImageScope && rewardConfiguredImageScope !== scope) {
    rewardSession = null; rewardDialogRevision++; rewardPublicRevision++; resetPrizeImages();setMemberPrizeAlert(false);
    rewardDialog.querySelector('[data-personal-prizes]').innerHTML = '';
  }
  rewardConfiguredImageScope = scope;
  if (typeof configureEventBoard === 'function') configureEventBoard(settings);
  try {
    const saved = JSON.parse(sessionStorage.getItem(typeof spaceStorageKey==='function'?spaceStorageKey("mazino-prizes-session"):"mazino-prizes-session") || "null");
    if (saved?.expiresAt > Date.now() && saved.token && saved.member) rewardSession = saved;
  } catch { rewardSession = null; saveRewardSession(); }
  if (!rewardSession) resetPrizeImages();
  else if (rewardSession.token!==previousToken) void refreshMemberPrizeAlert();
  if (typeof openMemberAccessLink === 'function') openMemberAccessLink();
}

function eventIsFinished(event) {
  return event.status === "closed" || (event.available !== undefined ? event.available === 0 : event.claimed >= event.total)
    || (event.endsAt > 0 && event.endsAt <= Date.now() + rewardClockOffset);
}
function eventWinnersMarkup(event) {
  if (!event.winners?.length) return "";
  const finished = eventIsFinished(event), names = event.winners.map((w) => w.nick).join(", ");
  const label = finished ? `${event.winners.length === 1 ? "Ganador" : "Ganadores"} del evento` : "Ganadores hasta ahora del evento";
  return `<p class="event-winners" role="status">${escapeHtml(label)} &quot;${escapeHtml(event.title)}&quot;: <strong>${escapeHtml(names)}</strong>.</p>`;
}
function renderPrizeEvents() {
  const container = rewardDialog.querySelector("[data-prize-events]");
  const savedKeys = new Map(Array.from(rewardDialog.querySelectorAll?.("[data-event-key]") || [], (input) => [input.dataset.eventKey, input.value]));
  const focused = document.activeElement?.dataset?.eventKey;
  const selection = focused ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const events = rewardEvents.filter((event) => (rewardSelf || event.ownerId === rewardOwner) && !eventIsFinished(event));
  container.innerHTML = events.map((event) => {
    const full = eventIsFinished(event);
    const start = new Date(event.startsAt).toLocaleString("es-PE", { timeZone: "America/Lima" });
    return `<section class="prize-item"><h3>${escapeHtml(event.title)}</h3><p>Apertura: ${escapeHtml(start)} (Perú)</p>${event.endsAt ? `<p>Término: ${escapeHtml(new Date(event.endsAt).toLocaleString('es-PE', { timeZone: 'America/Lima' }))} (Perú)</p>` : ''}<p data-event-opening></p><p>${event.claimed} de ${event.total} premios entregados</p>${eventWinnersMarkup(event)}${event.keyRequired && !full ? `<label class="event-key-field"><span>Clave de este evento</span><input type="password" inputmode="numeric" maxlength="6" autocomplete="off" data-event-key="${escapeHtml(event.id)}" /></label>` : ""}<button type="button" class="primary-action small-action" data-flash-claim="${escapeHtml(event.id)}" data-opens-at="${event.startsAt}" data-ends-at="${event.endsAt || 0}" data-full="${full ? "1" : "0"}" ${full || !rewardSession ? "disabled" : ""}>${full ? "Evento finalizado" : "Reclamar premio relámpago"}</button></section>`;
  }).join("");
  for (const input of rewardDialog.querySelectorAll?.("[data-event-key]") || []) {
    input.value = savedKeys.get(input.dataset.eventKey) || "";
    if (input.dataset.eventKey === focused) { input.focus?.(); if (selection?.every(Number.isInteger)) input.setSelectionRange?.(...selection); }
  }
  updateEventOpening();
}

function updateEventOpening() {
  const now = Date.now() + rewardClockOffset;
  for (const button of rewardDialog.querySelectorAll?.("[data-flash-claim]") || []) {
    const seconds = Math.max(0, Math.ceil((Number(button.dataset.opensAt) - now) / 1000));
    const ended = Number(button.dataset.endsAt) > 0 && Number(button.dataset.endsAt) <= now;
    const full = button.dataset.full === "1";
    button.disabled = !rewardSession || seconds > 0 || ended || full || rewardBusy;
    if (ended || full) button.closest('.prize-item').hidden = true;
    button.closest(".prize-item").querySelector("[data-event-opening]").textContent = full ? "Premios agotados" : ended ? "Evento finalizado" : seconds ? `Abre en ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Evento abierto";
  }
}
if (typeof setInterval === "function") {
  setInterval(() => {
    if (rewardDialog.open) updateEventOpening();
    if (memberPrizeAlert && (!rewardSession || rewardSession.expiresAt<=Date.now())) setMemberPrizeAlert(false);
  }, 1000);
  setInterval(() => { if (!document.hidden && rewardSession && !rewardBusy) void refreshMemberPrizeAlert(); }, 60000);
  setInterval(async () => {
    if (!rewardDialog.open || document.hidden || rewardBusy || rewardPublicBusy) return;
    rewardPublicBusy = true;
    try { await refreshPublicPrizeEvents(); } catch { /* Retain the last results during a connection outage. */ }
    finally { rewardPublicBusy = false; }
  }, 5000);
}

async function refreshPublicPrizeEvents() {
  const revision = ++rewardPublicRevision, dialogRevision = rewardDialogRevision;
  const source = rewardApi;
  const data = await prizeRequest("public");
  if (typeof acceptEventBoard === 'function') acceptEventBoard(data, source);
  if (!rewardDialog.open || revision !== rewardPublicRevision || dialogRevision !== rewardDialogRevision) return;
  rewardClockOffset = Number.isFinite(data.serverNow) ? data.serverNow - Date.now() : 0;
  const changed = JSON.stringify(rewardEvents) !== JSON.stringify(data.events);
  rewardEvents = data.events;
  if (changed) renderPrizeEvents();
  else updateEventOpening();
}

async function refreshPrizeDialog() {
  renderRewardIdentity();
  const revision = rewardDialogRevision, session = rewardSession?.token, imageContext = prizeImageContext();
  await refreshPublicPrizeEvents();
  if (!rewardDialog.open || revision !== rewardDialogRevision) return;
  const container = rewardDialog.querySelector("[data-personal-prizes]");
  container.innerHTML = "";
  rewardDialog.querySelector('[data-personal-donations]').innerHTML = '';
  if (!rewardSession) return;
  const personal = await prizeRequest("me");
  if (!rewardDialog.open || revision !== rewardDialogRevision || session !== rewardSession?.token || imageContext !== prizeImageContext()) return;
  setMemberPrizeAlert(personal.prizes.some(prize=>prize.status==='assigned' && !prize.eventId));
  renderPersonalDonations(personal.donations, personal.member?.nick || rewardSession.member.nick);
  renderMemberAccount(personal);
  container.innerHTML = '<h3 class="account-heading">Mis regalos</h3>' + (personal.prizes.map((prize) => prize.code ? prizeCodeMarkup(prize, personal.instructions)
    : `<section class="prize-item">${prizeImageMarkup(prize)}<h3>${escapeHtml(prize.label)}</h3><p>Premio personal disponible</p><button class="primary-action small-action" type="button" data-personal-claim="${escapeHtml(prize.id)}">Reclamar regalo</button></section>`).join("")
    || '<p class="muted">No tienes regalos pendientes. Cuando te envíen uno aparecerá aquí.</p>');
  hydratePrizeImages();
}

function prizeCodeMarkup(prize, instructions) {
  return `<section class="prize-item prize-revealed">${prizeImageMarkup(prize)}<h3>${escapeHtml(prize.label)}</h3><p>${escapeHtml(instructions)}</p><code class="prize-code">${escapeHtml(prize.code)}</code><div class="editor-actions"><button class="ghost-button" type="button" data-prize-copy="${escapeHtml(prize.id)}">Copiar código</button><button class="primary-action small-action" type="button" data-prize-ack="${escapeHtml(prize.id)}">Ya lo guardé</button></div></section>`;
}
const accountMonths = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const peruToday = () => new Date(Date.now() + rewardClockOffset - 5 * 3600000).toISOString().slice(0, 10);
// Whole days left to donate, counting today. Null when the date is not usable.
function goalDaysLeft(end) {
  const days = Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(peruToday() + 'T00:00:00Z')) / 86400000) + 1;
  return Number.isFinite(days) && days > 0 ? days : null;
}
function goalAdvice(goal) {
  if (goal.status === 'missing' || goal.status === 'fulfilled' || !(goal.remaining > 0)) return '';
  const days = goalDaysLeft(goal.end);
  if (!days) return '';
  const amount = Number(goal.remaining).toLocaleString('es-PE');
  if (days === 1) return `<p class="goal-advice"><strong>Hoy es el último día.</strong> Dona ${amount} Rcoin para llegar a tu meta.</p>`;
  return `<p class="goal-advice"><strong>Te quedan ${days} días.</strong> Dona ${amount} Rcoin en total, unos ${Math.ceil(goal.remaining / days).toLocaleString('es-PE')} por día.</p>`;
}
const accountNode = name => rewardDialog.querySelector(`[data-account-${name}]`);
function clearMemberAccount() { for (const name of ['summary', 'birthday', 'history']) { const node = accountNode(name); if (node) node.innerHTML = ''; } }
function birthdayFields() {
  return `<label><span>Día</span><select name="day" required><option value="">Día</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('')}</select></label>
    <label><span>Mes</span><select name="month" required><option value="">Mes</option>${accountMonths.map((month, i) => `<option value="${i + 1}">${month}</option>`).join('')}</select></label>`;
}
function renderMemberAccount(personal) {
  if (!accountNode('summary')) return;
  const pending = personal.prizes.filter(prize => prize.status === 'assigned' && !prize.eventId).length;
  const donations = personal.donations, goal = donations?.goals?.find(g => g.status !== 'fulfilled') || donations?.goals?.[0];
  const days = goal ? goalDaysLeft(goal.end) : null;
  const goalText = !goal ? ['Sin meta', 'No tienes una meta activa']
    : goal.status === 'fulfilled' ? ['¡Cumplida!', goal.title]
    : goal.status === 'missing' || goal.remaining == null ? ['Por confirmar', 'Falta una lectura de tus donaciones']
    : [`${Number(goal.remaining).toLocaleString('es-PE')} Rcoin`, days === 1 ? 'Hoy es el último día' : days ? `Quedan ${days} días` : goal.title];
  const tiles = [
    ['Regalos por reclamar', String(pending), personal.receivedTotal === undefined ? '' : `${personal.receivedTotal} ${personal.receivedTotal === 1 ? 'recibido' : 'recibidos'} en total`, pending > 0],
    ['He donado', donations?.total == null ? 'Sin registro' : `${Number(donations.total).toLocaleString('es-PE')} Rcoin`, donations?.readingOn ? `Al ${donations.readingOn.split('-').reverse().join('/')}` : '', false],
    [goal && goal.status === 'fulfilled' ? 'Mi meta' : 'Me falta para mi meta', goalText[0], goalText[1], false],
  ];
  accountNode('summary').innerHTML = `<dl class="account-tiles">${tiles.map(([label, value, note, strong]) => `<div${strong ? ' class="is-pending"' : ''}><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>${note ? `<small>${escapeHtml(note)}</small>` : ''}</div>`).join('')}</dl>`;
  // An older server does not send these fields: leave both sections out instead of showing wrong data.
  const birthday = personal.birthday;
  accountNode('birthday').innerHTML = birthday === undefined ? '' : birthday
    ? `<section class="account-section"><h3 class="account-heading">Mi cumpleaños</h3><p><strong>${birthday.day} de ${accountMonths[birthday.month - 1]}</strong></p><p class="muted">¿Está mal? Pide a tu líder que lo corrija.</p></section>`
    : `<section class="account-section account-birthday-missing"><h3 class="account-heading">¿Cuándo es tu cumpleaños?</h3><p>Guárdalo para que el círculo pueda enviarte un regalo ese día. Solo lo ven los administradores y se guarda una vez.</p><form class="account-birthday" data-account-birthday-form>${birthdayFields()}<button class="primary-action small-action" type="submit">Guardar</button></form></section>`;
  const claimed = personal.claimed;
  accountNode('history').innerHTML = !claimed?.length ? '' : `<details class="account-section"><summary>Regalos que ya recibí</summary><ul class="account-history">${claimed.map(row => `<li><strong>${escapeHtml(row.label)}</strong><small>${escapeHtml(new Date(row.claimedAt).toLocaleDateString('es-PE', { timeZone: 'America/Lima' }))}${row.eventTitle ? ` · ${escapeHtml(row.eventTitle)}` : ''}</small></li>`).join('')}</ul></details>`;
}
function renderPersonalDonations(data, nick) {
  const container = rewardDialog.querySelector('[data-personal-donations]');
  if (!data) { container.innerHTML = ''; return; }
  const number = value => value == null ? 'Pendiente de confirmar' : Number(value).toLocaleString('es-PE');
  const date = value => value ? String(value).split('-').reverse().join('/') : '';
  container.innerHTML = `<section class="personal-donations"><h3 class="account-heading">Mis donaciones: ${escapeHtml(nick)}</h3><p>Total registrado: <strong>${number(data.total)}${data.total != null ? ' Rcoin' : ''}</strong>${data.readingOn ? ` <small>Lectura: ${escapeHtml(date(data.readingOn))}</small>` : ''}</p>
    ${(data.goals || []).map(g => `<div class="personal-goal"><h4>${escapeHtml(g.title)}</h4><p class="muted">${escapeHtml(date(g.start))} al ${escapeHtml(date(g.end))}</p><dl><div><dt>Meta</dt><dd>${number(g.target)} Rcoin</dd></div><div><dt>Donado en el plazo</dt><dd>${number(g.donated)}${g.donated != null ? ' Rcoin' : ''}</dd></div><div><dt>Te falta</dt><dd>${number(g.remaining)}${g.remaining != null ? ' Rcoin' : ''}</dd></div></dl>${g.status === 'missing' ? '<p class="goal-pending">Faltan lecturas confirmadas para calcular esta meta. Consulta con el líder.</p>' : `<progress aria-label="Avance de la meta ${escapeHtml(g.title)}" max="${Number(g.target)}" value="${Math.max(0, Math.min(Number(g.target), Number(g.donated)))}"></progress><p class="goal-result ${g.status === 'fulfilled' ? 'fulfilled' : ''}">${g.status === 'fulfilled' ? 'Meta cumplida' : 'Meta en seguimiento'}</p>${goalAdvice(g)}`}${g.effectiveStart && g.effectiveStart !== g.start ? `<small>Cuenta desde tu ingreso: ${escapeHtml(date(g.effectiveStart))}</small>` : ''}</div>`).join('') || '<p class="muted">No tienes metas activas en este momento.</p>'}</section>`;
}

document.addEventListener("click", async (event) => {
  const trigger = event.target.closest("[data-prize-open]");
  if (!trigger) return;
  rewardDialogRevision++; rewardPublicRevision++;
  const revision = rewardDialogRevision;
  rewardOwner = trigger.dataset.prizeOpen;
  rewardSelf = trigger.dataset.prizeSelf !== undefined;
  const guest=trigger.dataset.guestAccess !== undefined;
  const guestNote=rewardDialog.querySelector('[data-guest-access-note]');if(guestNote)guestNote.hidden=!guest;
  const passwordLabel=rewardDialog.querySelector('[data-prize-password-label]');if(passwordLabel)passwordLabel.textContent=guest?'Tu clave de este grupo':'Tu clave del círculo';
  const name = guest || rewardSelf ? "" : trigger.dataset.prizeNick || trigger.textContent.trim();
  rewardDialog.querySelector("[data-prize-heading]").textContent = guest?"Participación en este grupo":rewardSelf?"Mi cuenta":`Premios de ${name}`;
  rewardDialog.querySelector("[data-prize-login]").reset();
  rewardDialog.querySelector('[name="nick"]').value = rewardSession?.member.nick || name;
  rewardDialog.querySelector("[data-prize-status]").textContent = "Cargando premios...";
  rewardDialog.querySelector("[data-personal-prizes]").innerHTML = "";
  rewardDialog.querySelector('[data-personal-donations]').innerHTML = '';
  rewardDialog.querySelector("[data-prize-events]").innerHTML = "";
  rewardEvents = [];
  rewardDialog.showModal();
  refreshPrizeDonationPreview();
  try {
    await refreshPrizeDialog();
    if (revision !== rewardDialogRevision || !rewardDialog.open) return;
    if (!rewardSession && rewardEvents.some((entry) => entry.ownerId === rewardOwner && !eventIsFinished(entry)) && rewardDialog.querySelector('[name="nick"]').value === name) rewardDialog.querySelector('[name="nick"]').value = "";
    rewardDialog.querySelector("[data-prize-status]").textContent = "";
  }
  catch (error) { rewardDialog.querySelector("[data-prize-status]").textContent = error.message; }
});

rewardDialog.querySelector("[data-prize-close]").addEventListener("click", () => rewardDialog.close());
rewardDialog.addEventListener("close", () => {
  if (typeof CouponImages !== 'undefined') CouponImages.close();
  rewardDialogRevision++; rewardPublicRevision++;
  rewardDialog.querySelector('[name="password"]').value = "";
  rewardDialog.querySelector("[data-personal-prizes]").innerHTML = "";
  rewardDialog.querySelector('[data-personal-donations]').innerHTML = '';
  refreshPrizeDonationPreview();
  rewardDialog.querySelector("[data-prize-events]").innerHTML = "";
});
rewardDialog.querySelector("[data-prize-login]").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (rewardBusy) return;
  rewardBusy = true;
  const button = event.target.querySelector('[type="submit"]'); button.disabled = true;
  try {
    const loginScope = prizeImageScope(), loginRevision = rewardDialogRevision;
    const session = await prizeRequest("login", { nick: event.target.nick.value, password: event.target.password.value });
    if (loginScope !== prizeImageScope() || loginRevision !== rewardDialogRevision || !rewardDialog.open) return;
    resetPrizeImages(); rewardSession = session;
    event.target.password.value = "";
    saveRewardSession();
    await refreshPrizeDialog();
    rewardDialog.querySelector("[data-prize-status]").textContent = "";
  } catch (error) { rewardDialog.querySelector("[data-prize-status]").textContent = error.message; }
  finally { rewardBusy = false; button.disabled = false; }
});

rewardDialog.addEventListener("submit", async (event) => {
  if (event.target?.dataset?.accountBirthdayForm === undefined) return;
  event.preventDefault();
  if (rewardBusy) return;
  const form = event.target, status = rewardDialog.querySelector("[data-prize-status]"), revision = rewardDialogRevision;
  const day = Number(form.elements.day.value), month = Number(form.elements.month.value);
  if (!confirm(`¿Tu cumpleaños es el ${day} de ${accountMonths[month - 1]}?\n\nDespués solo tu líder podrá corregirlo.`)) return;
  rewardBusy = true;
  try {
    await prizeRequest("birthday", { day, month });
    if (revision !== rewardDialogRevision || !rewardDialog.open) return;
    await refreshPrizeDialog();
    status.textContent = "Cumpleaños guardado.";
  } catch (error) { if (revision === rewardDialogRevision && rewardDialog.open) status.textContent = error.message; }
  finally { rewardBusy = false; }
});

rewardDialog.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-personal-claim],[data-flash-claim],[data-prize-copy],[data-prize-ack],[data-prize-logout]");
  if (!button || rewardBusy) return;
  const revision = rewardDialogRevision;
  rewardBusy = true; button.disabled = true;
  try {
    if (button.hasAttribute("data-prize-copy")) {
      const code = button.closest(".prize-item").querySelector(".prize-code").textContent;
      try { await navigator.clipboard.writeText(code); rewardDialog.querySelector("[data-prize-status]").textContent = "Código copiado. Pégalo en el cupón de R2Beat."; }
      catch { throw new Error("No se pudo copiar automáticamente. Selecciona el código para copiarlo."); }
    } else if (button.hasAttribute("data-prize-ack")) {
      if (typeof confirm === "function" && !confirm("¿Ya copiaste y guardaste este código?\n\nAl aceptar dejará de aparecer en tu usuario.")) return;
      await prizeRequest("acknowledge", { couponId: button.dataset.prizeAck });
      if (revision !== rewardDialogRevision || !rewardDialog.open) return;
      await refreshPrizeDialog();
      rewardDialog.querySelector("[data-prize-status]").textContent = "Premio guardado. Ya no aparecerá en tu usuario.";
    } else if (button.hasAttribute("data-prize-logout")) {
      resetPrizeImages();
      const token=rewardSession?.token;
      await prizeRequest("logout", {});
      if (token===rewardSession?.token) {
        rewardSession = null; setMemberPrizeAlert(false); resetPrizeImages(); saveRewardSession();
      }
      if (revision !== rewardDialogRevision || !rewardDialog.open) return;
      await refreshPrizeDialog();
    } else {
      const input = button.dataset.flashClaim ? button.closest(".prize-item").querySelector("[data-event-key]") : null;
      if (input && !/^\d{6}$/.test(input.value)) throw new Error("Escribe la clave de 6 números de este evento.");
      await prizeRequest("claim", button.dataset.flashClaim ? { eventId: button.dataset.flashClaim, eventKey: input?.value || "" } : { couponId: button.dataset.personalClaim });
      if (revision !== rewardDialogRevision || !rewardDialog.open) {void refreshMemberPrizeAlert();return;}
      await refreshPrizeDialog();
      rewardDialog.querySelector("[data-prize-status]").textContent = "Premio entregado. Copia tu código y guárdalo.";
    }
  } catch (error) {
    if (revision !== rewardDialogRevision || !rewardDialog.open) return;
    if (error.eventOutcome) {
      rewardPublicRevision++;
      const outcome = error.eventOutcome;
      const current = rewardEvents.findIndex((e) => e.id === outcome.id);
      if (current >= 0) rewardEvents[current] = outcome;
      else rewardEvents.push(outcome);
      renderPrizeEvents();
    }
    rewardDialog.querySelector("[data-prize-status]").textContent = error.message;
    if (!rewardSession) { rewardDialog.querySelector("[data-prize-login]").hidden = false; rewardDialog.querySelector("[data-personal-prizes]").innerHTML = ""; }
  } finally { rewardBusy = false; button.disabled = false; updateEventOpening(); }
});
