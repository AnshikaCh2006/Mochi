/* Readable transcript export. Contains message text and attachment names only. */
(function(){
  'use strict';
  const oneLine=v=>String(v??'').replace(/[\r\n\t]+/g,' ').trim();
  const safeMarkdown=v=>oneLine(v).replace(/[\\`*_{}\[\]()#+.!|>]/g,'\\$&').replace(/</g,'&lt;');
  const fileName=(title,format)=>{
    const name=oneLine(title).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/,'').slice(0,80)||'conversation';
    return 'mochi-'+name+'.'+(format==='text'?'txt':'md');
  };
  function transcript(chat,format='markdown',onlyReplies=false){
    const md=format!=='text', title=oneLine(chat.title)||'Conversation';
    const entries=(chat.messages||[]).filter(m=>m.role==='assistant'||(!onlyReplies&&m.role==='user'));
    const blocks=[md?'# '+safeMarkdown(title):title,md?'*Mochi AI conversation*':'Mochi AI conversation'];
    for(const m of entries){
      const label=m.role==='assistant'?'Mochi':'You';
      const mode=m.role==='assistant'&&m.mode&&m.mode!=='quick'?' · '+window.MochiModes.get(m.mode).label:'';
      const state=m.incomplete?' (incomplete reply)':'';
      const header=(md?'## ':'')+label+mode+state;
      const content=String(m.text??'');
      const attachment=m.fileName?'\n\n'+(md?'*Attachment: '+safeMarkdown(m.fileName)+' (original not included)*':'Attachment: '+oneLine(m.fileName)+' (original not included)'):'';
      blocks.push(header+'\n\n'+content+attachment);
    }
    return {text:blocks.join('\n\n')+'\n',name:fileName(title,format),mime:md?'text/markdown;charset=utf-8':'text/plain;charset=utf-8',count:entries.length};
  }
  window.MochiConversationExport={transcript,fileName};
})();
