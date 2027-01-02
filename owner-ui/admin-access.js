let rewardAccessPage=0;
function matchesRewardAccessFilter(member){
  const value=$('[data-access-filter]').value||'all';
  return value==='missing'?!member.hasPassword:value==='generated'?!!member.hasPassword:value==='paused'?!!member.hasPassword&&!member.loginEnabled:true;
}
function renderMemberAccessDirectory(){
  const active=rewardAdminState.members.filter(m=>m.active),query=adminSearchKey($('[data-access-search]').value);
  const rows=[...active].sort((a,b)=>Number(!!a.hasPassword)-Number(!!b.hasPassword)).filter(m=>matchesRewardAccessFilter(m)&&adminSearchKey(m.nick).includes(query));
  const pages=Math.max(1,Math.ceil(rows.length/20));rewardAccessPage=Math.min(rewardAccessPage,pages-1);
  $('[data-access-summary]').textContent=`${active.filter(m=>m.hasPassword).length} de ${active.length} integrantes ya tienen cuenta · ${active.filter(m=>!m.hasPassword).length} sin cuenta`;
  $('[data-access-rows]').innerHTML=rows.slice(rewardAccessPage*20,rewardAccessPage*20+20).map(m=>`<tr><td>${escapeHtml(m.nick)}</td><td>${!m.hasPassword?'Sin cuenta':m.loginEnabled?'Con cuenta':'Cuenta pausada'}</td><td><button class="mini-button" type="button" data-access-choose="${escapeHtml(m.id)}" data-access-then="link"${m.hasPassword&&!m.loginEnabled?' disabled':''}>${m.hasPassword?'Cambiar clave':'Crear enlace'}</button>${m.hasPassword?`<button class="mini-button" type="button" data-access-choose="${escapeHtml(m.id)}" data-access-then="pause">${m.loginEnabled?'Pausar':'Reanudar'}</button>`:''}</td></tr>`).join('')||'<tr><td colspan="3">No hay integrantes con estos filtros.</td></tr>';
  $('[data-access-page]').textContent=`Pagina ${rewardAccessPage+1} de ${pages}`;
  $('[data-access-prev]').disabled=rewardAccessPage===0;$('[data-access-next]').disabled=rewardAccessPage>=pages-1;
}
$('[data-access-filter]').addEventListener('change',()=>{rewardAccessPage=0;clearRewardCredential();rewardMemberOptions();renderMemberAccessDirectory();});
$('[data-access-search]').addEventListener('input',()=>{rewardAccessPage=0;renderMemberAccessDirectory();});
$('[data-access-prev]').addEventListener('click',()=>{rewardAccessPage--;renderMemberAccessDirectory();});
$('[data-access-next]').addEventListener('click',()=>{rewardAccessPage++;renderMemberAccessDirectory();});
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-access-choose]');if(!button||$('[data-dashboard]').hidden||rewardAdminBusy)return;
  const member=rewardAdminState.members.find(m=>m.active&&m.id===button.dataset.accessChoose);if(!member)return;
  clearRewardCredential();$('[data-reward-member]').value=member.id;rewardMemberOptions();renderRewardDelivery();
  if(button.dataset.accessThen==='link')$('[data-reward-password]').click();
  else if(button.dataset.accessThen==='pause'&&(!member.loginEnabled||confirm(`¿Pausar la cuenta de ${member.nick}? No podrá entrar hasta que la reanudes. Sus regalos se conservan.`)))$('[data-reward-disable]').click();
});
$('[data-logout]').addEventListener('click',()=>{rewardAccessPage=0;$('[data-access-rows]').innerHTML='';$('[data-access-summary]').textContent='';});
renderMemberAccessDirectory();
