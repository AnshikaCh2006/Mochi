/* Local-only attachment storage; original file bytes never enter localStorage. */
(function(){
  'use strict';
  const MAX_MEDIA=5*1024*1024, MAX_TEXT=250000;
  const mediaTypes={'png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg','webp':'image/webp','pdf':'application/pdf'};
  const textExtensions=new Set(['txt','md','csv','json','js','py','html','css','ts','java','cpp','log']);
  function classify(file){
    const ext=file.name.split('.').pop().toLowerCase();
    const mime=mediaTypes[ext]||Object.values(mediaTypes).find(x=>x===file.type);
    if(mime){
      if(file.size>MAX_MEDIA)throw new Error('Images and PDFs must be 5 MB or smaller.');
      if(file.size===0)throw new Error('This file is empty.');
      return {type:'media',mime,label:mime==='application/pdf'?'PDF':'Image'};
    }
    if(textExtensions.has(ext)||file.type?.startsWith('text/')){
      if(file.size>MAX_TEXT)throw new Error('Text files must be smaller than 250 KB.');
      return {type:'text',mime:'text/plain',label:'Text'};
    }
    throw new Error('Choose a PNG, JPEG, WebP, PDF, or supported text file.');
  }
  function sizeLabel(n){return n>=1024*1024?(n/(1024*1024)).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
  function openDB(){
    return new Promise((resolve,reject)=>{
      const request=indexedDB.open('mochi-attachments',1);
      request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('files'))request.result.createObjectStore('files')};
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(new Error('Browser attachment storage is unavailable.'));
      request.onblocked=()=>reject(new Error('Attachment storage is blocked. Close other Mochi tabs and retry.'));
    });
  }
  async function operation(mode,call){
    const db=await openDB();
    return new Promise((resolve,reject)=>{
      let result;const tx=db.transaction('files',mode);
      const request=call(tx.objectStore('files'));
      request.onsuccess=()=>{result=request.result};
      tx.oncomplete=()=>{db.close();resolve(result)};
      tx.onerror=tx.onabort=()=>{db.close();reject(new Error('Could not save or access the attachment in this browser.'))};
    });
  }
  const save=(id,blob)=>operation('readwrite',store=>store.put(blob,id));
  const get=id=>operation('readonly',store=>store.get(id));
  const remove=id=>operation('readwrite',store=>store.delete(id));
  const clear=()=>operation('readwrite',store=>store.clear());
  async function base64(blob){
    const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';
    const step=16384;
    for(let i=0;i<bytes.length;i+=step)binary+=String.fromCharCode(...bytes.subarray(i,i+step));
    return btoa(binary);
  }
  async function contents(messages,load=get){
    let total=0;
    const result=[];
    for(const m of messages){
      const parts=[{text:m.text+(m.fileContent?'\n\nAttached file ('+m.fileName+'):\n'+m.fileContent:'')}];
      if(m.fileId){
        const file=await load(m.fileId);
        if(!file)throw new Error('An earlier attachment is missing from this browser. Start a new chat and attach the file again.');
        total+=file.size;
        if(total>12*1024*1024)throw new Error('This conversation contains too many large attachments. Start a new chat to analyze another file.');
        parts.push({text:'Attached file: '+m.fileName},{inline_data:{mime_type:m.fileMime,data:await base64(file)}});
      }
      result.push({role:m.role==='assistant'?'model':'user',parts});
    }
    return result;
  }
  window.MochiFiles={classify,sizeLabel,save,get,remove,clear,contents,base64};
})();
