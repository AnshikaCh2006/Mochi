(function(){
  'use strict';
  let installPrompt=null;
  const button=document.getElementById('installApp'),dialog=document.getElementById('installDialog');
  const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  function renderInstall(){button.hidden=installed()}
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;renderInstall()});
  window.addEventListener('appinstalled',()=>{installPrompt=null;renderInstall();if(dialog.open)dialog.close()});
  button.addEventListener('click',async()=>{
    if(installPrompt){
      const prompt=installPrompt;installPrompt=null;
      try{await prompt.prompt();const choice=await prompt.userChoice;if(choice.outcome==='accepted')button.hidden=true;else renderInstall()}
      catch{dialog.showModal()}
    }else dialog.showModal();
  });
  document.getElementById('closeInstall').onclick=()=>dialog.close();
  const notice=document.getElementById('offlineNotice');
  function network(){notice.hidden=navigator.onLine!==false}
  window.addEventListener('online',network);window.addEventListener('offline',network);
  renderInstall();network();
  if('serviceWorker' in navigator){
    window.addEventListener('load',()=>{
      navigator.serviceWorker.register('sw.js',{scope:'./'}).catch(e=>console.warn('Offline app setup unavailable:',e.message));
    });
  }
})();
