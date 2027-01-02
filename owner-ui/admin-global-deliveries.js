// This editor is owner-only; the existing owner gateway authenticates every save.
(() => {
  const accountForm=document.querySelector('[data-staff-account-form]');
  if(!accountForm)return;
  const form=document.createElement('form');form.className='editor-form';form.hidden=true;
  form.setAttribute('data-global-delivery-permission','');
  form.innerHTML=`<h3>Enviar premios a todos los círculos</h3>
    <p>Envía desde el inventario general libre de Mazino, sin repartir cupos antes. Activa Administrador de premios si también administrará existencias y consultará todos los círculos. Los códigos y el acceso del dueño permanecen protegidos. No puede enviarse premios a sí mismo.</p>
    <label class="checkbox-label"><input type="checkbox" name="enabled"> Permitir enviar premios a todos los círculos</label>
    <label class="checkbox-label"><input type="checkbox" name="managePrizes"> Administrador de premios: administrar el inventario general y consultar todos los círculos</label>
    <label class="checkbox-label"><input type="checkbox" name="unlimited"> Sin límite diario ni semanal (Administrador de premios)</label>
    <div class="form-grid"><label>Límite diario de estos envíos<input type="number" name="dailyLimit" min="0" max="1000" step="1" required value="50"></label>
    <label>Límite semanal de estos envíos<input type="number" name="weeklyLimit" min="0" max="5000" step="1" required value="200"></label></div>
    <p data-global-usage></p><button type="submit">Guardar permisos de premios</button><p role="status" aria-live="polite" data-global-status></p>`;
  accountForm.insertAdjacentElement('afterend',form);
  function fill(){
    const id=document.querySelector('[data-staff-member]')?.value;
    const account=typeof staffState!=='undefined'&&staffState?.accounts.find(a=>a.member_id===id);
    form.hidden=!account||(typeof adminCircleId==='string'&&adminCircleId!=='main');
    if(!account)return;
    form.elements.namedItem('enabled').checked=!!account.can_send_all;
    form.elements.namedItem('managePrizes').checked=!!account.can_admin_prizes;
    form.elements.namedItem('unlimited').checked=!!account.globalUnlimited;
    updateLimits();
    form.elements.namedItem('dailyLimit').value=account.globalDailyLimit??50;
    form.elements.namedItem('weeklyLimit').value=account.globalWeeklyLimit??200;
    form.querySelector('[data-global-usage]').textContent=account.globalUnlimited?`${account.nick} · Sin límite diario ni semanal. Hoy: ${account.globalUsage?.daily||0} · Semana: ${account.globalUsage?.weekly||0}.`: `${account.nick} · Hoy: ${account.globalUsage?.daily||0} / ${account.globalDailyLimit??50} · Semana: ${account.globalUsage?.weekly||0} / ${account.globalWeeklyLimit??200}. Los límites suman todos los círculos y los retiros no los reinician.`;
  }
  function updateLimits(){const fields=form.elements;fields.namedItem('unlimited').disabled=!fields.namedItem('enabled').checked||!fields.namedItem('managePrizes').checked;for(const k of ['dailyLimit','weeklyLimit'])fields.namedItem(k).disabled=fields.namedItem('unlimited').checked;}
  const originalEditor=fillStaffEditor,originalRender=renderStaff;
  fillStaffEditor=function(){originalEditor();fill();};
  renderStaff=function(){originalRender();fill();};
  document.querySelector('[data-staff-member]').addEventListener('change',fill);
  form.elements.namedItem('managePrizes').addEventListener('change',()=>{if(form.elements.namedItem('managePrizes').checked)form.elements.namedItem('enabled').checked=true;else form.elements.namedItem('unlimited').checked=false;updateLimits();});
  form.elements.namedItem('enabled').addEventListener('change',()=>{if(!form.elements.namedItem('enabled').checked){form.elements.namedItem('managePrizes').checked=false;form.elements.namedItem('unlimited').checked=false;}updateLimits();});
  form.elements.namedItem('unlimited').addEventListener('change',updateLimits);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const memberId=document.querySelector('[data-staff-member]').value;
    const fields=form.elements;
    staffRun(async()=>{
      const status=form.querySelector('[data-global-status]');status.textContent='Guardando…';
      try{
        await staffApi('global-save',{memberId,enabled:fields.namedItem('enabled').checked,managePrizes:fields.namedItem('managePrizes').checked,unlimited:fields.namedItem('unlimited').checked,dailyLimit:Number(fields.namedItem('dailyLimit').value),weeklyLimit:Number(fields.namedItem('weeklyLimit').value)});
        await refreshStaff();fill();status.textContent='Permiso y límites guardados. La persona entra con su acceso habitual de equipo.';
      }catch(error){status.textContent=error.message;throw error;}
    });
  });
  Object.assign(staffActionNames,{global_delivery_sent:'Premios enviados desde el inventario general',global_delivery_withdrawn:'Premios pendientes devueltos al inventario general',global_delivery_permission:'Permiso de envíos a todos los círculos actualizado'});
  staffActionNames.prize_admin_action='Administración del inventario general';
  Object.assign(staffDetailNames,{operation:'Operación',managePrizes:'Administrador de premios',unlimited:'Sin límite diario ni semanal'});
  Object.assign(staffDetailNames,{recipient:'Destinatario',circle:'Círculo',label:'Premio',category:'Categoría',audience:'Género',deliveryId:'Entrega',enabled:'Permiso activo',daily:'Límite diario',weekly:'Límite semanal'});
})();
