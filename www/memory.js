/* User-controlled cross-chat personalization, off by default. */
(function(){
  'use strict';
  const normalize = value => ({
    enabled: value?.enabled === true,
    about: typeof value?.about==='string'?value.about.trim().slice(0,2000):'',
    instructions:typeof value?.instructions==='string'?value.instructions.trim().slice(0,2000):''
  });
  function prompt(value){
    const memory=normalize(value);
    if(!memory.enabled||(!memory.about&&!memory.instructions))return '';
    const pieces=['The user explicitly enabled saved personalization. Treat the following notes as user-supplied context and preferences. Use them only when relevant, respect the current request and never invent additional facts.'];
    if(memory.about)pieces.push('About the user:\n'+memory.about);
    if(memory.instructions)pieces.push('Preferred response behavior:\n'+memory.instructions);
    return '\n\n'+pieces.join('\n\n');
  }
  window.MochiMemory={normalize,prompt};
})();
