/* Reusable prompt catalog. Custom prompts are device-local preferences. */
(function(){
  'use strict';
  const modes=window.MochiModes;
  const builtins=[
    ['Explain a concept','study','Explain [topic] in simple language. Begin with the basic idea, give a practical example and end with a short recap.'],
    ['Quiz me','study','Quiz me on [topic] with one question at a time. Wait for my answer and explain mistakes before moving on.'],
    ['Make a study plan','study','Create a realistic study plan for [subject] by [deadline]. Divide the work into manageable sessions and include revision time.'],
    ['Debug my code','code','Help me debug this code. Ask for any missing context, identify the root cause, show a minimal fix and explain how to test it.\n\n[Paste code and error here]'],
    ['Review my code','code','Review the following code for correctness, readability and edge cases. Suggest improvements in order of importance.\n\n[Paste code here]'],
    ['Draft an email','creative','Draft a clear, professional email to [recipient] about [topic]. Keep the tone friendly and concise. Ask for any essential details you need.'],
    ['Brainstorm ideas','creative','Brainstorm 10 original ideas for [goal]. Include a short description for each and identify three promising ideas to explore.'],
    ['Compare options','deep','Compare [option A] and [option B] for [goal]. Explain the important trade-offs, assumptions and a practical recommendation.'],
    ['Summarize text','quick','Summarize the following text into key takeaways and action items, without adding unsupported facts.\n\n[Paste text here]']
  ].map(([title,mode,text],i)=>({id:'builtin-'+i,title,mode,text}));
  function normalize(value){
    const kept=[],ids=new Set();
    if(!Array.isArray(value))return kept;
    for(const p of value.slice(0,100)){
      if(kept.length>=30)break;
      if(!p||typeof p.id!=='string'||!/^custom-[a-zA-Z0-9-]{1,80}$/.test(p.id)||ids.has(p.id)||typeof p.title!=='string'||typeof p.text!=='string')continue;
      const title=p.title.trim().slice(0,70),text=p.text.trim().slice(0,4000);
      if(!title||!text)continue;ids.add(p.id);kept.push({id:p.id,title,mode:modes.valid(p.mode),text});
    }
    return kept;
  }
  function search(custom,query,mode){
    const q=String(query||'').trim().toLowerCase();
    return [...normalize(custom),...builtins].filter(p=>(mode==='all'||p.mode===mode)&&(!q||(p.title+' '+p.text).toLowerCase().includes(q)));
  }
  window.MochiPrompts={builtins,normalize,search};
})();
