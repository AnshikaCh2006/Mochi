/* Gemini response streaming using SSE; no additional dependencies. */
(function(){
  'use strict';
  function extractText(data){
    if(data?.error) throw new Error(data.error.message||'AI response failed.');
    return data?.candidates?.[0]?.content?.parts?.filter(p=>!p.thought&&typeof p.text==='string').map(p=>p.text).join('')||'';
  }
  async function readResponse(response,onChunk){
    if(!response.ok){
      let message='API returned '+response.status;
      try{const data=await response.json();message=data.error?.message||message}catch{}
      throw new Error(message);
    }
    if(!(response.headers.get('content-type')||'').includes('text/event-stream')||!response.body){
      const data=await response.json();
      for(const item of Array.isArray(data)?data:[data]){
        const text=extractText(item);if(text)onChunk(text);
      }
      return;
    }
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let buffer='',done=false;
    function event(block){
      const data=block.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).replace(/^ /,'')).join('\n');
      if(!data)return;
      if(data.trim()==='[DONE]'){done=true;return}
      const text=extractText(JSON.parse(data));if(text)onChunk(text);
    }
    function drain(final){
      let sep;
      while((sep=/\r?\n\r?\n/.exec(buffer))!==null){
        const block=buffer.slice(0,sep.index);buffer=buffer.slice(sep.index+sep[0].length);
        event(block);if(done)return;
      }
      if(final&&buffer.trim()){event(buffer);buffer=''}
    }
    try{
      while(!done){
        const item=await reader.read();
        if(item.done){buffer+=decoder.decode();drain(true);break}
        buffer+=decoder.decode(item.value,{stream:true});drain(false);
      }
    }finally{
      try{await reader.cancel()}catch{}
      reader.releaseLock();
    }
  }
  window.MochiStream={readResponse,extractText};
})();
