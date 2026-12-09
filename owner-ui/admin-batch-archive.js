(() => {
  const trigger = document.querySelector('[data-batch-archive-open]');
  if (!trigger) return;
  const modal = document.createElement('dialog');
  modal.className = 'batch-archive-dialog';
  modal.setAttribute('aria-labelledby', 'batch-archive-title');
  modal.innerHTML = `<header><h2 id="batch-archive-title">Eliminar cupones por lote</h2><button type="button" class="ghost-button" data-close>Cerrar</button></header>
    <div class="batch-archive-body">
      <p>Retira los cupones disponibles del círculo elegido, incluidos los disponibles en cupos de líderes. Se conserva el registro de sus códigos y su historial.</p>
      <form class="settings-grid" data-form>
        <label>Círculo<select name="spaceId" required></select></label>
        <label>Lote<select name="batchId" required></select></label>
        <p class="wide" data-selection></p>
        <div class="wide" data-selection-image></div>
        <button type="submit" class="ghost-button">Revisar eliminación</button>
      </form>
      <section data-preview hidden aria-label="Vista previa de eliminación">
        <h3 data-destination></h3><p data-batch-name></p><p data-labels></p><div data-image></div>
        <p class="batch-archive-quantity" data-count></p><p data-pools></p><p data-protected></p>
        <p>Esta confirmación retira exactamente los cupones de la vista previa. Los asignados, eventos y reclamados quedan protegidos.</p>
        <div class="editor-actions"><button type="button" class="ghost-button" data-back>Volver a editar</button><button type="button" class="primary-action" data-confirm>Confirmar eliminación</button></div>
      </section>
      <p role="status" class="form-status" data-status></p>
    </div>`;
  document.body.append(modal);
  const get = selector => modal.querySelector(selector);
  const form = get('[data-form]'), circle = form.elements.spaceId, batch = form.elements.batchId;
  const preview = get('[data-preview]'), status = get('[data-status]'), close = get('[data-close]');
  const confirm = get('[data-confirm]'), back = get('[data-back]');
  let data = null, pending = null, revision = 0, imageRevision = 0, busy = false;
  const active = () => modal.open && !document.querySelector('[data-dashboard]').hidden;
  const call = (action, body) => api('/api/admin/spaces/batch-archive-' + action, {
    method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
  });
  function lock(value) {
    busy = value;
    for (const element of [...form.elements, close, confirm, back]) element.disabled = value;
  }
  function editMode() {
    pending = null;
    preview.hidden = true;
    form.hidden = false;
    get('[data-image]').replaceChildren();
  }
  function closeModal() {
    if (busy) return;
    revision++; imageRevision++; editMode();
    get('[data-selection-image]').replaceChildren();
    status.textContent = '';
    modal.close();
    if (trigger.isConnected) trigger.focus();
  }
  async function selection() {
    const selected = data?.batches.find(item => item.id === batch.value);
    const request = ++imageRevision, version = revision;
    const image = get('[data-selection-image]');
    image.replaceChildren();
    get('[data-selection]').textContent = selected ? selected.available + ' disponibles de ' + selected.total + ' cupones en el lote.' : '';
    if (!selected?.hasImage) return;
    try {
      const result = await call('images', { spaceId: circle.value, batchIds: [selected.id] });
      if (!active() || request !== imageRevision || version !== revision) return;
      const thumbnail = CouponImages.thumbnail(result.images[0]?.imageData, selected.name);
      if (thumbnail) image.append(thumbnail);
    } catch (error) {
      if (active() && request === imageRevision && version === revision) image.textContent = 'No se pudo cargar la imagen. Puedes reintentar eligiendo de nuevo el lote.';
    }
  }
  async function load(spaceId, message = '') {
    const version = ++revision;
    imageRevision++; editMode(); lock(true);
    status.textContent = 'Consultando lotes del círculo…';
    get('[data-selection-image]').replaceChildren();
    get('[data-selection]').textContent = '';
    try {
      const result = await call('state', { spaceId });
      if (!active() || version !== revision) return;
      data = result;
      circle.replaceChildren(...result.spaces.map(space => new Option(space.name, space.id)));
      circle.value = result.space.id;
      batch.replaceChildren(new Option('Elige un lote', ''), ...result.batches.map(item =>
        new Option(item.name + ' · ' + item.available + ' disponibles', item.id)));
      status.textContent = message || (result.batches.length ? 'Elige el lote y revisa la vista previa antes de confirmar.' : 'Este círculo todavía no tiene lotes de cupones.');
    } catch (error) {
      if (active() && version === revision) status.textContent = error.message;
    } finally {
      if (version === revision) lock(false);
    }
  }
  trigger.addEventListener('click', () => {
    if (modal.open) return;
    modal.showModal();
    load(typeof adminCircleId === 'string' ? adminCircleId : 'main');
  });
  circle.addEventListener('change', () => load(circle.value));
  batch.addEventListener('change', selection);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !batch.value) return;
    const version = revision; lock(true); status.textContent = 'Preparando vista previa…';
    try {
      const result = await call('preview', { spaceId: circle.value, batchId: batch.value, includeStaffPools: true });
      if (!active() || version !== revision) return;
      pending = result;
      get('[data-destination]').textContent = result.circle;
      get('[data-batch-name]').textContent = 'Lote: ' + result.batchName;
      get('[data-labels]').textContent = 'Premios: ' + result.labels.join(', ');
      get('[data-count]').textContent = 'Se eliminarán ' + result.counts.eligible + ' cupones disponibles.';
      get('[data-pools]').textContent = result.counts.fromStaffPools + ' de ellos están disponibles en cupos de líderes.';
      const counts = result.counts;
      get('[data-protected]').textContent = 'Se conservan ' + counts.protected + ': ' + counts.assigned +
        ' asignados, ' + counts.events + ' ligados a eventos, ' + counts.claimed + ' reclamados o reconocidos, ' +
        (counts.archived + counts.other + counts.staffPools) + ' con otro estado protegido.';
      const image = get('[data-image]'); image.replaceChildren();
      const thumbnail = CouponImages.thumbnail(result.imageData, result.batchName);
      if (thumbnail) image.append(thumbnail);
      else image.textContent = 'Este lote no tiene imagen de referencia.';
      form.hidden = true; preview.hidden = false; status.textContent = 'Revisa el círculo, el lote y la cantidad.';
      confirm.textContent = 'Confirmar eliminación de ' + result.counts.eligible;
    } catch (error) {
      if (active() && version === revision) status.textContent = error.message;
    } finally {
      if (version === revision) lock(false);
    }
  });
  confirm.addEventListener('click', async () => {
    if (busy || !pending) return;
    const current = pending, version = revision; lock(true); status.textContent = 'Aplicando eliminación…';
    try {
      const result = await call('confirm', { id: current.id, confirmed: true });
      if (!active() || version !== revision) return;
      lock(false);
      await load(current.spaceId, result.archived + ' cupones disponibles retirados de ' + current.circle + '. El historial se conservó.');
      if (typeof refreshAdminPrizes === 'function') void refreshAdminPrizes();
      if (typeof refreshStaff === 'function') void refreshStaff();
    } catch (error) {
      if (active() && version === revision) status.textContent = error.message;
    } finally {
      if (version === revision) lock(false);
    }
  });
  back.addEventListener('click', () => { if (!busy) { editMode(); status.textContent = ''; } });
  close.addEventListener('click', closeModal);
  modal.addEventListener('cancel', event => { event.preventDefault(); closeModal(); });
  new MutationObserver(() => {
    if (!document.querySelector('[data-dashboard]').hidden) return;
    lock(false); closeModal(); data = null; circle.replaceChildren(); batch.replaceChildren();
  }).observe(document.querySelector('[data-dashboard]'), { attributes: true, attributeFilter: ['hidden'] });
  if (typeof trackingActions !== 'undefined') trackingActions.batch_archived = 'Cupón retirado por lote';
  if (typeof staffActionNames !== 'undefined') staffActionNames.coupon_batch_archived = 'Disponibles retirados por lote';
})();

