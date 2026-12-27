/* Portable, device-local JSON backup format. No API keys or credentials. */
(function(){
  'use strict';
  const MAX_BYTES=50*1024*1024, MAX_MEDIA=5*1024*1024;
  const mimeTypes=new Set(['image/png','image/jpeg','image/webp','application/pdf']);
  const str=(v,max=1000000)=>typeof v==='string'?v.slice(0,max):'';
  const profileData=p=>({
    name:str(p?.name,40)||'Friend',dark:p?.dark===true,
    style:['Balanced','Concise','Detailed','Creative'].includes(p?.style)?p.style:'Balanced',
    mode:window.MochiModes.valid(p?.mode),
    voiceLanguage:['en-IN','en-US','en-GB','hi-IN'].includes(p?.voiceLanguage)?p.voiceLanguage:'en-IN',
    memory:window.MochiMemory.normalize(p?.memory),
    customPrompts:window.MochiPrompts.normalize(p?.customPrompts)
  });
  function cleanMessage(m){
    if(!m||!['user','assistant'].includes(m.role)||typeof m.text!=='string')throw new Error('Backup contains an invalid message.');
    const result={role:m.role,text:str(m.text),mode:window.MochiModes.valid(m.mode)};
    if(m.incomplete===true)result.incomplete=true;
    if(m.role==='assistant'&&m.saved===true){result.saved=true;if(Number.isFinite(m.savedAt)&&m.savedAt>=0)result.savedAt=m.savedAt;}
    if(m.fileName)result.fileName=str(m.fileName,300);
    if(typeof m.fileContent==='string')result.fileContent=str(m.fileContent,250000);
    if(m.fileId&&mimeTypes.has(m.fileMime)){
      result.fileId=str(m.fileId,120);result.fileMime=m.fileMime;
      if(Number.isFinite(m.fileSize)&&m.fileSize>=0)result.fileSize=m.fileSize;
    }
    return result;
  }
  function cleanChat(c){
    if(!c||typeof c.id!=='string'||!Array.isArray(c.messages)||c.messages.length>5000)throw new Error('Backup contains an invalid conversation.');
    return {id:str(c.id,120)||crypto.randomUUID(),title:str(c.title,80)||'Untitled conversation',created:Number.isFinite(c.created)?c.created:Date.now(),pinned:c.pinned===true,archived:c.archived===true,messages:c.messages.map(cleanMessage)};
  }
  async function create(chats,profile,includeProfile){
    const clean=chats.map(cleanChat),ids=new Map();let total=0;
    for(const c of clean)for(const m of c.messages)if(m.fileId&&!ids.has(m.fileId)){
      const blob=await window.MochiFiles.get(m.fileId);
      if(!blob)throw new Error('An original attachment is missing. Export text chats instead, or delete that conversation.');
      if(blob.size>MAX_MEDIA)throw new Error('An attachment is too large to include in this backup.');
      total+=blob.size;if(total>32*1024*1024)throw new Error('Attachments exceed the backup size limit. Export text chats or remove unneeded large attachments.');
      ids.set(m.fileId,{id:m.fileId,mime:m.fileMime,data:await window.MochiFiles.base64(blob)});
    }
    const backup={format:'mochi-backup',version:1,createdAt:new Date().toISOString(),chats:clean,attachments:[...ids.values()]};
    if(includeProfile)backup.profile=profileData(profile);
    const text=JSON.stringify(backup);
    if(new Blob([text]).size>MAX_BYTES)throw new Error('Backup exceeds 50 MB. Export text chats instead.');
    return text;
  }
  function parse(text){
    let raw;try{raw=JSON.parse(text)}catch{throw new Error('This file is not valid JSON.')}
    const legacy=Array.isArray(raw);
    if(!legacy&&(raw?.format!=='mochi-backup'||raw.version!==1))throw new Error('Choose a Mochi backup or an exported Mochi chat JSON file.');
    const source=legacy?raw:raw.chats;
    if(!Array.isArray(source)||source.length>2000)throw new Error('Invalid or oversized conversation list.');
    const chats=source.map(cleanChat),attachments=new Map();
    if(!legacy){
      if(!Array.isArray(raw.attachments)||raw.attachments.length>2000)throw new Error('Invalid attachment list.');
      let total=0;
      for(const a of raw.attachments){
        if(typeof a?.id!=='string'||!mimeTypes.has(a.mime)||typeof a.data!=='string'||a.data.length>Math.ceil(MAX_MEDIA/3)*4||a.data.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(a.data))throw new Error('Invalid attachment in backup.');
        const bytes=Uint8Array.from(atob(a.data),c=>c.charCodeAt(0));total+=bytes.length;
        if(bytes.length>MAX_MEDIA||total>32*1024*1024)throw new Error('Attachment data exceeds the backup limit.');
        if(attachments.has(a.id))throw new Error('Duplicate attachment ID.');
        attachments.set(a.id,{mime:a.mime,blob:new Blob([bytes],{type:a.mime})});
      }
    }
    let missing=0;
    for(const c of chats)for(const m of c.messages)if(m.fileId){
      const a=attachments.get(m.fileId);
      if(!a||a.mime!==m.fileMime){
        if(!legacy)throw new Error('Backup is missing an attachment or has an invalid file type.');
        delete m.fileId;delete m.fileMime;delete m.fileSize;m.fileName=(m.fileName||'File')+' (original not included)';missing++;
      }
    }
    return {chats,attachments,profile:!legacy&&raw.profile?profileData(raw.profile):null,missing};
  }
  const fingerprint=c=>JSON.stringify({title:c.title,messages:c.messages.map(m=>({...m,fileId:undefined}))});
  function planRestore(parsed,current){
    const known=new Map(current.map(c=>[c.id,fingerprint(cleanChat(c))])),ids=new Set(current.map(c=>c.id));
    const chats=[],media=[];let skipped=0;
    for(const original of parsed.chats){
      if(known.get(original.id)===fingerprint(original)){skipped++;continue}
      const c=structuredClone(original);
      if(ids.has(c.id))c.id=crypto.randomUUID();
      ids.add(c.id);known.set(original.id,fingerprint(original));
      for(const m of c.messages)if(m.fileId){
        const old=m.fileId;const a=parsed.attachments.get(old);const newId=crypto.randomUUID();
        // One saved blob per conversation/message avoids shared deletion problems.
        m.fileId=newId;media.push({id:newId,blob:a.blob});
      }
      chats.push(c);
    }
    return {chats,media,skipped};
  }
  window.MochiBackup={MAX_BYTES,create,parse,planRestore,profileData};
})();
