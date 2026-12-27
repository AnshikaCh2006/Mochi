(function(){
  'use strict';
  document.getElementById('installApp').hidden=true;
  const notice=document.getElementById('offlineNotice');
  function network(){notice.hidden=navigator.onLine!==false}
  window.addEventListener('online',network);
  window.addEventListener('offline',network);
  network();
})();
