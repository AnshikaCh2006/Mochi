'use strict';
const $=id=>document.getElementById(id);
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
let currentUser=null;
const storageKey=base=>currentUser?.uid?'mochi.'+base+'.'+currentUser.uid:'lumi.'+base;
let chats=read('lumi.chats',[]), profile=read('lumi.profile',{name:'Anshika',dark:false,style:'Balanced'}), active=read('lumi.active',null), key='', selectedModel='', connectionState='disconnected', connectionMessage='', reconnecting=false, hasSavedKey=false, busy=false, attached=null, controller=null;
if(!Array.isArray(chats))chats=[];
if(!chats.some(c=>c.id===active))active=null;
let historyView=chats.find(c=>c.id===active)?.archived===true?'archive':'chats';
const styles=['Balanced','Concise','Detailed','Creative'];
const modes=window.MochiModes;
const files=window.MochiFiles;
const memory=window.MochiMemory;
const backup=window.MochiBackup;
const prompts=window.MochiPrompts;
profile.customPrompts=prompts.normalize(profile.customPrompts);
let editingPrompt=null;
let restoreData=null,backupProcessing=false;
const voice=window.MochiVoice;
let dictating=false,dictationGeneration=0,readingButton=null;
const voiceLanguages=['en-IN','en-US','en-GB','hi-IN'];
const voiceLanguage=()=>voiceLanguages.includes(profile.voiceLanguage)?profile.voiceLanguage:'en-IN';
profile.memory=memory.normalize(profile.memory);
let preparing=false, openChatMenu=null, renameTarget=null, editTarget=null;
profile.mode=modes.valid(profile.mode);
let toastTimer, pendingText='', pendingMode='quick', pendingDraw=0;
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3000)}
function persist(){if(!currentUser?.uid)return;try{localStorage.setItem(storageKey('chats'),JSON.stringify(chats));localStorage.setItem(storageKey('active'),JSON.stringify(active));localStorage.setItem(storageKey('profile'),JSON.stringify(profile))}catch{toast('Storage is full. Export your chats to keep a backup.')}}
function loadAccountData(user){
  currentUser=user;
  const uidChats=read(storageKey('chats'),null);
  const uidProfile=read(storageKey('profile'),null);
  const uidActive=read(storageKey('active'),null);
  const defaultName=(user.displayName||user.email?.split('@')[0]||'Friend').slice(0,40);
  if(uidChats===null){
    // Keep legacy local chats private to the first account that claims them.
    const claimed=localStorage.getItem('mochi.legacyOwner');
    const legacyChats=read('lumi.chats',[]);
    if(!claimed&&Array.isArray(legacyChats)&&legacyChats.length){
      chats=legacyChats;
      try{localStorage.setItem('mochi.legacyOwner',user.uid)}catch{}
    }else{
      chats=[];
    }
  }else{
    chats=Array.isArray(uidChats)?uidChats:[];
  }
  const baseProfile=uidProfile||{name:defaultName,dark:read('lumi.profile',{}).dark===true,style:'Balanced'};
  if(!baseProfile.name||baseProfile.name==='Friend')baseProfile.name=defaultName;
  profile=baseProfile;
  profile.customPrompts=prompts.normalize(profile.customPrompts);
  profile.memory=memory.normalize(profile.memory);
  profile.mode=modes.valid(profile.mode);
  active=chats.some(c=>c.id===uidActive)?uidActive:null;
  historyView=chats.find(c=>c.id===active)?.archived===true?'archive':'chats';
  attached=null;
  $('attachment').hidden=true;
  openChatMenu=null;
  persist();
}
function getChat(){return chats.find(c=>c.id===active)}
let transcriptChat=null,transcriptResult=null;
function renderTranscript(){
  if(!transcriptChat)return;
  transcriptResult=window.MochiConversationExport.transcript(transcriptChat,$('transcriptFormat').value,$('transcriptScope').value==='replies');
  $('transcriptTitle').textContent=transcriptChat.title;
  $('transcriptPreview').value=transcriptResult.text;
  $('transcriptInfo').textContent=transcriptResult.count+' '+(transcriptResult.count===1?'message':'messages')+' · '+transcriptResult.name;
  $('downloadTranscript').disabled=transcriptResult.count===0;$('copyTranscript').disabled=transcriptResult.count===0;
}
function openTranscript(c){
  if(busy&&c.id===active)return toast('Finish the current response before exporting this chat.');
  stopDictating(true);openChatMenu=null;renderHistory();
  transcriptChat=c;$('transcriptFormat').value='markdown';$('transcriptScope').value='all';renderTranscript();$('transcriptDialog').showModal();
}
$('transcriptFormat').onchange=renderTranscript;$('transcriptScope').onchange=renderTranscript;
$('closeTranscript').onclick=()=>$('transcriptDialog').close();
$('transcriptDialog').addEventListener('close',()=>{transcriptChat=null;transcriptResult=null;$('transcriptPreview').value=''});
$('copyTranscript').onclick=async()=>{
  if(!transcriptResult?.count)return;
  try{await window.MochiNative.copyText(transcriptResult.text);toast('Conversation copied')}
  catch{toast('Copy not available. Select the text in the preview instead.')}
};
$('downloadTranscript').onclick=async()=>{
  if(!transcriptResult?.count)return;
  try{await window.MochiNative.saveFile(new Blob([transcriptResult.text],{type:transcriptResult.mime}),transcriptResult.name)}
  catch(e){toast(e.message||'Could not prepare the conversation export.')}
};

function savedEntries(query=''){
  const q=query.trim().toLowerCase(), found=[];
  for(const c of chats)for(const [i,m] of c.messages.entries()){
    if(m.role==='assistant'&&m.saved===true&&(!q||(c.title+' '+m.text).toLowerCase().includes(q)))found.push({c,m,i});
  }
  return found.sort((a,b)=>(b.m.savedAt||0)-(a.m.savedAt||0));
}
function updateSavedCount(){
  const n=savedEntries().length;
  $('savedCount').textContent=String(n);$('savedCount').hidden=n===0;
}
function toggleSaved(m){
  const previous=m.saved,oldTime=m.savedAt;
  if(previous===true){delete m.saved;delete m.savedAt}
  else{m.saved=true;m.savedAt=Date.now()}
  try{localStorage.setItem(storageKey('chats'),JSON.stringify(chats))}
  catch{if(previous===undefined)delete m.saved;else m.saved=previous;if(oldTime===undefined)delete m.savedAt;else m.savedAt=oldTime;toast('Storage is full. Could not update bookmark.');return false}
  updateSavedCount();toast(m.saved?'Reply saved':'Bookmark removed');return true;
}
function setSaveButton(button,m){button.textContent=m.saved?'★ Saved':'☆ Save reply';button.setAttribute('aria-pressed',String(m.saved===true));button.title=m.saved?'Remove saved reply':'Save this reply'}
function renderSaved(){
  const query=$('savedSearch').value,entries=savedEntries(query),root=$('savedList');
  root.replaceChildren();
  $('savedSummary').textContent=entries.length+' saved '+(entries.length===1?'reply':'replies');
  if(!entries.length){const empty=document.createElement('div');empty.className='saved-empty';empty.textContent=query.trim()?'No saved replies match your search.':'Nothing saved yet. Tap “Save reply” beneath any Mochi answer to keep it here.';root.append(empty);return}
  for(const {c,m,i} of entries){
    const card=document.createElement('article');card.className='saved-card';
    const title=document.createElement('h3');title.textContent=c.title;card.append(title);
    const details=document.createElement('details');const summary=document.createElement('summary');summary.textContent=m.text.replace(/\s+/g,' ').slice(0,145)+(m.text.length>145?'…':'');details.append(summary);
    const answer=document.createElement('div');answer.className='content saved-answer';details.append(answer);
    details.addEventListener('toggle',()=>{if(details.open&&!answer.hasChildNodes())window.MochiMarkdown.render(m.text,answer)});
    card.append(details);
    const actions=document.createElement('div');actions.className='msg-actions';
    const action=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;actions.append(b);return b};
    action('Copy',async()=>{try{await window.MochiNative.copyText(m.text);toast('Copied')}catch{toast('Unable to copy. Open the reply to select its text.')}});
    action('Open chat',()=>{if(busy||preparing)return toast('Finish the current response first.');stopDictating(true);active=c.id;historyView=c.archived===true?'archive':'chats';openChatMenu=null;persist();$('savedDialog').close();closeMobile();render();requestAnimationFrame(()=>{const target=$('messages').children[i];if(target){target.scrollIntoView({block:'center',behavior:'instant'});target.classList.add('saved-highlight');setTimeout(()=>target.classList.remove('saved-highlight'),1800)}})});
    action('Unsave',()=>{if(toggleSaved(m)){if(getChat()===c){const b=$('messages').children[i]?.querySelector('.save-reply');if(b)setSaveButton(b,m)}renderSaved()}});
    card.append(actions);root.append(card);
  }
}
$('savedReplies').onclick=()=>{stopDictating(true);$('savedSearch').value='';renderSaved();$('savedDialog').showModal()};
$('savedSearch').oninput=renderSaved;$('closeSaved').onclick=()=>$('savedDialog').close();

function storePrompts(list){
  const next={...profile,customPrompts:prompts.normalize(list)};
  try{localStorage.setItem(storageKey('profile'),JSON.stringify(next));profile=next;return true}
  catch{toast('Storage is full. Could not save prompts.');return false}
}
function showPromptLibrary(reset=false){
  if(reset){$('promptSearch').value='';$('promptFilter').value='all'}
  renderPrompts();$('promptDialog').showModal();
}
function usePrompt(p){
  if(busy||preparing||dictating)return toast('Finish the current response or dictation first.');
  if($('input').value.trim()&&!confirm('Replace your current message draft with this prompt?'))return;
  selectMode(p.mode);$('input').value=p.text;$('promptDialog').close();closeMobile();$('input').focus();$('input').setSelectionRange(0,0);toast('Prompt added. Customize it before sending.');
}
function editPrompt(p){
  if(!p&&profile.customPrompts.length>=30)return toast('You can save up to 30 custom prompts.');
  editingPrompt=p?.id||null;$('promptEditorTitle').textContent=p?'Edit prompt':'New prompt';
  $('promptTitle').value=p?.title||'';$('promptMode').value=p?.mode||profile.mode;$('promptText').value=p?.text||'';
  $('promptDialog').close();$('promptEditor').showModal();$('promptTitle').focus();
}
function renderPrompts(){
  const root=$('promptList'),items=prompts.search(profile.customPrompts,$('promptSearch').value,$('promptFilter').value);
  root.replaceChildren();$('promptSummary').textContent=items.length+' '+(items.length===1?'prompt':'prompts');
  if(!items.length){const empty=document.createElement('div');empty.className='saved-empty';empty.textContent='No matching prompts. Try another search or create your own.';root.append(empty);return}
  for(const p of items){
    const card=document.createElement('article');card.className='prompt-card';
    const head=document.createElement('div');head.className='prompt-card-head';
    const title=document.createElement('h3');title.textContent=p.title;head.append(title);
    const tag=document.createElement('span');tag.className='prompt-mode-tag';tag.textContent=modes.get(p.mode).label;head.append(tag);card.append(head);
    const preview=document.createElement('p');preview.className='prompt-preview';preview.textContent=p.text;card.append(preview);
    const actions=document.createElement('div');actions.className='msg-actions';
    function add(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;actions.append(b);return b}
    add('Use prompt',()=>usePrompt(p)).className='use-prompt';
    if(p.id.startsWith('custom-')){
      add('Edit',()=>editPrompt(p));
      add('Delete',()=>{if(confirm('Delete this custom prompt?')&&storePrompts(profile.customPrompts.filter(x=>x.id!==p.id))){renderPrompts();toast('Custom prompt deleted')}});
    }
    card.append(actions);root.append(card);
  }
}
$('promptLibrary').onclick=()=>{stopDictating(true);showPromptLibrary(true)};
$('promptSearch').oninput=renderPrompts;$('promptFilter').onchange=renderPrompts;
$('closePrompts').onclick=()=>$('promptDialog').close();$('newPrompt').onclick=()=>editPrompt(null);
function returnToPrompts(){$('promptEditor').close();showPromptLibrary()}
$('cancelPrompt').onclick=returnToPrompts;$('promptEditor').addEventListener('cancel',e=>{e.preventDefault();returnToPrompts()});
$('promptForm').onsubmit=e=>{
  e.preventDefault();const title=$('promptTitle').value.trim(),text=$('promptText').value.trim(),mode=modes.valid($('promptMode').value);
  if(!title||!text)return toast('Enter a name and prompt.');
  if(!editingPrompt&&profile.customPrompts.length>=30)return toast('You can save up to 30 custom prompts.');
  const p={id:editingPrompt||'custom-'+crypto.randomUUID(),title,text,mode};
  const next=editingPrompt?profile.customPrompts.map(x=>x.id===editingPrompt?p:x):[p,...profile.customPrompts];
  if(storePrompts(next)){$('promptSearch').value='';$('promptFilter').value='all';returnToPrompts();toast('Custom prompt saved')}
};
function setModeUI(){const current=modes.get(profile.mode);$('mode').value=profile.mode;$('modeIcon').textContent=current.icon;$('input').placeholder=current.placeholder;}
function selectMode(id){profile.mode=modes.valid(id);setModeUI();persist();}
function memoryUI(){$('memoryBadge').hidden=!profile.memory.enabled;}
function updateMemoryCounts(){$('aboutCount').textContent=$('memoryAbout').value.length+' / 2000';$('instructionCount').textContent=$('memoryInstructions').value.length+' / 2000'}
function openMemory(){$('memoryEnabled').checked=profile.memory.enabled;$('memoryAbout').value=profile.memory.about;$('memoryInstructions').value=profile.memory.instructions;updateMemoryCounts();$('memoryDialog').showModal()}
$('memory').onclick=openMemory;$('memoryCancel').onclick=()=>$('memoryDialog').close();$('memoryAbout').oninput=updateMemoryCounts;$('memoryInstructions').oninput=updateMemoryCounts;
$('memoryForm').onsubmit=e=>{e.preventDefault();profile.memory=memory.normalize({enabled:$('memoryEnabled').checked,about:$('memoryAbout').value,instructions:$('memoryInstructions').value});persist();memoryUI();$('memoryDialog').close();toast(profile.memory.enabled?'Memory saved and enabled':'Memory saved, but turned off')};
$('memoryClear').onclick=()=>{if(!confirm('Forget all saved memory and turn it off? Your existing chats will remain.'))return;profile.memory=memory.normalize(null);persist();memoryUI();$('memoryEnabled').checked=false;$('memoryAbout').value='';$('memoryInstructions').value='';updateMemoryCounts();toast('Saved memory cleared')};
function dictateUI(value){dictating=value;$('voiceStatus').hidden=!value;$('mic').classList.toggle('listening',value);$('mic').setAttribute('aria-label',value?'Stop dictation':'Start dictation');$('mic').title=value?'Stop dictation':'Dictate a question';$('input').readOnly=value;$('send').disabled=value||preparing;}
function stopDictating(cancel=false){if(cancel){dictationGeneration++;dictateUI(false)}if(!voice.stopDictation(cancel))dictateUI(false)}
$('mic').onclick=()=>{if(!voice.canDictate)return toast('Voice dictation is not supported by this browser.');if(busy||preparing)return;if(dictating){stopDictating();return}voice.stopSpeaking();const base=$('input').value.trim(),generation=++dictationGeneration;voice.dictate({language:voiceLanguage(),onText:text=>{if(generation===dictationGeneration)$('input').value=[base,text].filter(Boolean).join(' ')},onState:value=>{if(generation===dictationGeneration)dictateUI(value)},onError:toast})};
function speakAnswer(button,text){if(readingButton===button){voice.stopSpeaking();return}stopDictating(true);voice.speak(text,voiceLanguage(),value=>{button.textContent=value?'Stop reading':'Read aloud';button.setAttribute('aria-pressed',String(value));button.title=value?'Stop reading this answer':'Read this answer aloud';if(value)readingButton=button;else if(readingButton===button)readingButton=null},toast)}
const BACKEND_URL='https://mochi-brown-two.vercel.app';
function getBackendUrl(){return BACKEND_URL}
function syncSystemBars(){const isDark=!!profile.dark;const meta=$('themeColorMeta');if(meta)meta.setAttribute('content',isDark?'#472535':'#FFFFFF');const splashActive=!!document.getElementById('mochiSplash');window.MochiNative?.setSystemBars?.({dark:isDark,splash:splashActive})}
function setProfile(){const name=profile.name||currentUser?.displayName||'Friend';$('welcomeName').textContent=name+'?';$('profileName').textContent=name;$('avatar').textContent=name.charAt(0).toUpperCase();$('name').value=name;document.body.classList.toggle('dark',!!profile.dark);$('responseStyle').value=styles.includes(profile.style)?profile.style:'Balanced';$('voiceLanguage').value=voiceLanguage();setModeUI();memoryUI();$('theme').querySelector('span').textContent=profile.dark?'☀':'☾';syncSystemBars()}
function formatModelName(name){return String(name||'').replace('models/','').replace(/^gemini-/,'Gemini ')}
function status(){
  const connected=!!currentUser&&!!selectedModel&&connectionState==='connected';
  const offlineSaved=!!currentUser&&!!selectedModel&&connectionState==='offline';
  $('modelBadge').classList.toggle('connected',connected||offlineSaved);
  if(connected){
    $('modelBadge').lastChild.textContent=' '+formatModelName(selectedModel);
  }else if(offlineSaved){
    $('modelBadge').lastChild.textContent=' '+formatModelName(selectedModel)+' · Offline';
  }else if(connectionState==='connecting'){
    $('modelBadge').lastChild.textContent=' Connecting…';
  }else if(currentUser&&connectionState==='error'){
    $('modelBadge').lastChild.textContent=' Reconnect';
  }else{
    $('modelBadge').lastChild.textContent=' Not connected';
  }
  $('connectTop').innerHTML=currentUser?'✳ '+(profile.name||currentUser.displayName||'Account'):'✳ Sign in';
  const accName=$('accountName'),accEmail=$('accountEmail'),accBadge=$('accountBadge');
  if(accName)accName.textContent=currentUser?(currentUser.displayName||profile.name||'Mochi User'):'—';
  if(accEmail)accEmail.textContent=currentUser?(currentUser.email||'Signed in'):'Not signed in';
  if(accBadge)accBadge.textContent=currentUser?(currentUser.emailVerified?'Verified':'Unverified'):'Signed out';
  const disconnectBtn=$('disconnectKey');
  if(disconnectBtn)disconnectBtn.hidden=!currentUser;
  if(connectionMessage){
    $('connectionStatus').textContent=connectionMessage;
  }else if(connected){
    $('connectionStatus').textContent='Connected to '+selectedModel.replace('models/','')+' via Mochi backend.';
  }else{
    $('connectionStatus').textContent='Not connected.';
  }
}
function deleteChat(c){
  if(busy||preparing)return toast('Finish the current response first.');
  if(!confirm('Delete this conversation and its saved attachments?'))return;
  c.messages.forEach(m=>{if(m.fileId)files.remove(m.fileId).catch(()=>toast('An attachment could not be removed from browser storage.'))});
  chats=chats.filter(x=>x.id!==c.id);
  if(active===c.id)active=null;
  openChatMenu=null;persist();render();
}
function openRename(c){
  renameTarget=c.id;openChatMenu=null;renderHistory();
  $('renameInput').value=c.title;$('renameDialog').showModal();$('renameInput').focus();$('renameInput').select();
}
function setHistoryView(view){
  historyView=view==='archive'?'archive':'chats';openChatMenu=null;renderHistory();
}
$('activeChats').onclick=()=>setHistoryView('chats');
$('archivedChats').onclick=()=>setHistoryView('archive');
function updateArchiveNotice(){
  $('archiveNotice').hidden=getChat()?.archived!==true;
}
function toggleArchive(c){
  if(busy||preparing)return toast('Finish the current response first.');
  const was=c.archived;const wasView=historyView;
  if(was===true)delete c.archived;else c.archived=true;
  try{localStorage.setItem(storageKey('chats'),JSON.stringify(chats))}
  catch{if(was===undefined)delete c.archived;else c.archived=was;historyView=wasView;return toast('Could not update archive. Browser storage may be full.')}
  openChatMenu=null;
  if(active===c.id)historyView=c.archived===true?'archive':'chats';
  renderHistory();updateArchiveNotice();toast(c.archived?'Conversation archived':'Conversation restored to chats');
}
$('restoreArchived').onclick=()=>{const c=getChat();if(c?.archived===true)toggleArchive(c)};
function renderHistory(){
  const q=$('search').value.trim().toLowerCase(),root=$('history');
  const nArchived=chats.filter(c=>c.archived===true).length;
  $('activeChatCount').textContent=String(chats.length-nArchived);$('archiveCount').textContent=String(nArchived);
  $('activeChats').setAttribute('aria-pressed',String(historyView==='chats'));$('archivedChats').setAttribute('aria-pressed',String(historyView==='archive'));
  const visible=chats.filter(c=>(c.archived===true)===(historyView==='archive')).filter(c=>!q||[c.title,...c.messages.map(m=>m.text+' '+(m.fileName||''))].some(t=>String(t).toLowerCase().includes(q)))
    .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned));
  root.replaceChildren();
  if(!visible.length){const p=document.createElement('p');p.className='history-empty';p.textContent=q?'No matching conversations.':historyView==='archive'?'Archived conversations will appear here.':'Your conversations will appear here.';root.append(p)}
  let hadPinned=false;
  for(const c of visible){
    if(c.pinned&&!hadPinned){const label=document.createElement('div');label.className='history-group';label.textContent='Pinned';root.append(label);hadPinned=true}
    else if(!c.pinned&&hadPinned){const label=document.createElement('div');label.className='history-group';label.textContent='Other conversations';root.append(label);hadPinned=false}
    const group=document.createElement('div');group.className='history-item';
    const row=document.createElement('div');row.className='history-row'+(c.id===active?' active':'');
    const title=document.createElement('button');title.className='history-title';title.textContent=(c.pinned?'★  ':'◇  ')+c.title;title.title=c.title;
    title.onclick=()=>{if(busy||preparing){toast('Finish the current response first.');return}stopDictating(true);openChatMenu=null;active=c.id;persist();render();closeMobile()};
    const menu=document.createElement('button');menu.className='history-del history-more';menu.textContent='⋯';menu.setAttribute('aria-label','Options for '+c.title);menu.setAttribute('aria-expanded',String(openChatMenu===c.id));menu.onclick=()=>{openChatMenu=openChatMenu===c.id?null:c.id;renderHistory()};
    row.append(title,menu);group.append(row);
    if(openChatMenu===c.id){
      const panel=document.createElement('div');panel.className='history-options';
      const add=(label,fn,destructive=false)=>{const b=document.createElement('button');b.textContent=label;b.className=destructive?'danger':'';b.onclick=fn;panel.append(b)};
      add('Rename',()=>openRename(c));
      add('Export conversation',()=>openTranscript(c));
      add(c.archived===true?'Restore to chats':'Archive chat',()=>toggleArchive(c));
      add(c.pinned?'Unpin chat':'Pin chat',()=>{c.pinned=!c.pinned;openChatMenu=null;persist();renderHistory();toast(c.pinned?'Conversation pinned':'Conversation unpinned')});
      add('Delete',()=>deleteChat(c),true);
      group.append(panel);
    }
    root.append(group);
  }
}
function openEdit(c,i){
  if(busy||preparing)return;
  if(!key||!selectedModel){toast('Connect AI to regenerate the edited message.');openSettings();return}
  editTarget={id:c.id,index:i};
  $('editInput').value=c.messages[i].text;$('editDialog').showModal();$('editInput').focus();
}
$('renameCancel').onclick=()=>$('renameDialog').close();
$('renameForm').onsubmit=e=>{
  e.preventDefault();const c=chats.find(x=>x.id===renameTarget),title=$('renameInput').value.trim();
  if(!c||!title)return;c.title=title;persist();$('renameDialog').close();renderHistory();toast('Conversation renamed');
};
$('editCancel').onclick=()=>$('editDialog').close();
$('editForm').onsubmit=e=>{
  e.preventDefault();const c=chats.find(x=>x.id===editTarget?.id),i=editTarget?.index,text=$('editInput').value.trim();
  if(!c||!text||busy||preparing||!key||!selectedModel||c.id!==active)return;
  if(c.messages.findLastIndex(m=>m.role==='user')!==i)return;
  if(c.messages.slice(i+1).some(m=>m.saved)&&!confirm('Editing will replace the saved reply and remove its bookmark. Continue?'))return;const previous=c.messages[i].text;c.messages[i].text=text;
  if(i===0&&c.title===previous.slice(0,48))c.title=text.slice(0,48);
  c.messages.splice(i+1);persist();$('editDialog').close();ask(c);
};
function render(){voice.stopSpeaking();const c=getChat();const messages=c?.messages||[];$('welcome').hidden=messages.length>0;$('welcome').style.display=messages.length?'none':'';$('messages').classList.toggle('visible',messages.length>0||busy);const root=$('messages');root.replaceChildren();messages.forEach((m,i)=>{const div=document.createElement('article');div.className='message '+m.role;const bubble=document.createElement('div');bubble.className='bubble';if(m.role==='assistant'){const avatar=document.createElement('div');avatar.className='msg-avatar';avatar.setAttribute('aria-label','Mochi');div.append(avatar);const title=document.createElement('strong');title.textContent='Mochi';if(m.mode&&m.mode!=='quick'){const label=document.createElement('span');label.className='message-mode';label.textContent=modes.get(m.mode).label;title.append(label)}if(m.incomplete){const state=document.createElement('span');state.className='message-mode';state.textContent='Incomplete';title.append(state)}bubble.append(title);const content=document.createElement('div');content.className='content';window.MochiMarkdown.render(m.text,content);bubble.append(content);const actions=document.createElement('div');actions.className='msg-actions';const copy=document.createElement('button');copy.textContent='Copy';copy.onclick=async()=>{try{await window.MochiNative.copyText(m.text);toast('Copied')}catch{toast('Unable to copy. Select the text instead.')}};actions.append(copy);const saveReply=document.createElement('button');saveReply.className='save-reply';setSaveButton(saveReply,m);saveReply.onclick=()=>{if(toggleSaved(m))setSaveButton(saveReply,m)};actions.append(saveReply);const speak=document.createElement('button');speak.textContent='Read aloud';speak.setAttribute('aria-pressed','false');speak.disabled=!voice.canSpeak;speak.title=voice.canSpeak?'Read this answer aloud':'Speech playback unavailable in this browser';speak.onclick=()=>speakAnswer(speak,m.text);actions.append(speak);if(i===messages.length-1&&!busy){const retry=document.createElement('button');retry.textContent='Regenerate';retry.onclick=()=>{if(!key)return openSettings();if(m.saved&&!confirm('Regenerate this saved reply? Its bookmark will be removed.'))return;c.messages.pop();persist();ask(c)};actions.append(retry)}bubble.append(actions)}else{bubble.textContent=m.text;if(m.fileName){const f=document.createElement('div');f.className='attachment sent-attachment';f.textContent=(m.fileMime==='application/pdf'?'PDF':m.fileMime?.startsWith('image')?'Image':'File')+' · '+m.fileName;if(m.fileSize){const small=document.createElement('small');small.textContent=' · '+files.sizeLabel(m.fileSize);f.append(small)}if(m.fileId){const download=document.createElement('button');download.type='button';download.textContent='Save';download.setAttribute('aria-label','Save original '+m.fileName);download.onclick=async()=>{try{const blob=await files.get(m.fileId);if(!blob)throw Error('File no longer available.');await window.MochiNative.saveFile(blob,m.fileName)}catch(e){toast(e.message)}};f.append(download)}bubble.append(f)}}if(m.role==='user'&&!busy&&!preparing&&i===messages.findLastIndex(x=>x.role==='user')){const edit=document.createElement('button');edit.className='message-edit';edit.type='button';edit.textContent='Edit';edit.setAttribute('aria-label','Edit latest message');edit.onclick=()=>openEdit(c,i);bubble.append(edit)}div.append(bubble);root.append(div)});if(busy){const row=document.createElement('div');row.className='message assistant';const av=document.createElement('div');av.className='msg-avatar';av.setAttribute('aria-label','Mochi');const b=document.createElement('div');b.className='bubble streaming-bubble';const title=document.createElement('strong');title.textContent='Mochi';b.append(title);const content=document.createElement('div');content.className='content';content.id='streamContent';b.append(content);const progress=document.createElement('div');progress.id='streamStatus';progress.className='stream-status';progress.setAttribute('role','status');progress.textContent='Thinking…';b.append(progress);row.append(av,b);root.append(row);drawPending()}else if(messages.at(-1)?.role==='user'){const row=document.createElement('div');row.className='message assistant';const av=document.createElement('div');av.className='msg-avatar';av.setAttribute('aria-label','Mochi');const b=document.createElement('div');b.className='bubble';b.textContent='Response not received.';const a=document.createElement('div');a.className='msg-actions';const r=document.createElement('button');r.textContent='Retry response';r.onclick=()=>key?ask(c):openSettings();a.append(r);b.append(a);row.append(av,b);root.append(row)}renderHistory();updateArchiveNotice();updateSavedCount();requestAnimationFrame(()=>{$('thread').scrollTop=$('thread').scrollHeight})}
function openSettings(){stopDictating(true);$('name').value=profile.name;$('responseStyle').value=styles.includes(profile.style)?profile.style:'Balanced';$('voiceLanguage').value=voiceLanguage();status();$('dialog').showModal()}
function closeMobile(){document.querySelector('.shell').classList.remove('mobile-open')}
function newChat(){if(busy||preparing)return toast('Finish the current response first.');stopDictating(true);active=null;historyView='chats';openChatMenu=null;attached=null;$('attachment').hidden=true;$('input').value='';persist();render();closeMobile();$('input').focus()}
function setBusy(value){busy=value;$('send').textContent=value?'■':'➤';$('send').setAttribute('aria-label',value?'Stop response':'Send message');$('send').title=value?'Stop response':'Send message';$('input').disabled=value;$('mode').disabled=value;$('mic').disabled=value}
function drawPending(){
  const content=$('streamContent'),status=$('streamStatus'),thread=$('thread');
  if(!content||!status)return;
  const follow=thread.scrollHeight-thread.scrollTop-thread.clientHeight<120;
  if(pendingText){window.MochiMarkdown.render(pendingText,content);status.textContent='Generating…'}
  else status.textContent=pendingMode==='deep'?'Working through the problem…':'Thinking…';
  if(follow)thread.scrollTop=thread.scrollHeight;
}
function queuePendingDraw(){
  if(pendingDraw)return;
  pendingDraw=setTimeout(()=>{pendingDraw=0;drawPending()},70);
}
async function ask(c){
  if(busy||!key||!selectedModel)return;
  if(navigator.onLine===false){toast('Reconnect to generate a response.');render();return}
  stopDictating(true);
  const requestMode=modes.valid(c.messages.at(-1)?.mode||profile.mode);
  pendingText='';pendingMode=requestMode;
  setBusy(true);render();controller=new AbortController();
  try{
    const contents=await files.contents(c.messages);
    if(controller.signal.aborted)throw new DOMException('Stopped','AbortError');
    const freshToken=await window.MochiAuth.getIdToken(false);
    if(!freshToken)throw new Error('Your session expired. Please sign in again.');
    key=freshToken;
    const payload=JSON.stringify({
      model:selectedModel,
      systemInstruction:{parts:[{text:modes.systemPrompt(requestMode,profile.style)+memory.prompt(profile.memory)}]},
      contents
    });
    if(new Blob([payload]).size>16*1024*1024)throw new Error('This chat is too large to send. Start a new chat with fewer attachments.');
    let response=await fetch(BACKEND_URL+'/api/chat',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+freshToken},
      body:payload,
      signal:controller.signal
    });
    if(response.status===401){
      const renewed=await window.MochiAuth.getIdToken(true);
      if(renewed){
        key=renewed;
        response=await fetch(BACKEND_URL+'/api/chat',{
          method:'POST',
          headers:{'Content-Type':'application/json','Authorization':'Bearer '+renewed},
          body:payload,
          signal:controller.signal
        });
      }
    }
    await window.MochiStream.readResponse(response,chunk=>{pendingText+=chunk;queuePendingDraw()});
    if(!pendingText.trim())throw new Error('No text response returned. Try a different prompt or model.');
    c.messages.push({role:'assistant',text:pendingText.trim(),mode:requestMode});
    persist();
  }catch(e){
    if(pendingText.trim()){
      c.messages.push({role:'assistant',text:pendingText.trim(),mode:requestMode,incomplete:true});persist();
    }
    toast(e.name==='AbortError'?'Response stopped.':String(e.message||e).slice(0,200));
  }finally{
    clearTimeout(pendingDraw);pendingDraw=0;pendingText='';controller=null;setBusy(false);render();$('input').focus();
  }
}
async function send(){
  if(busy){controller?.abort();return}
  if(preparing||dictating)return;
  const text=$('input').value.trim();
  if(!text&&!attached)return;
  if(navigator.onLine===false){toast('You are offline. Your draft is kept.');return}
  if(!key||!selectedModel){toast('Connect an AI model first. Your message is kept.');openSettings();return}
  let c=getChat();
  if(c?.messages.at(-1)?.role==='user'){toast('Retry the previous message before sending another.');return}
  const attachment=attached;
  const message={role:'user',text:text||'Review this attached file.',mode:profile.mode};
  preparing=true;$('send').disabled=true;$('attach').disabled=true;$('input').disabled=true;$('mode').disabled=true;
  try{
    if(attachment){
      message.fileName=attachment.name;message.fileSize=attachment.size;
      if(attachment.type==='media'){
        message.fileId=crypto.randomUUID();message.fileMime=attachment.mime;
        await files.save(message.fileId,attachment.blob);
      }else message.fileContent=attachment.content;
    }
    if(!c){c={id:crypto.randomUUID(),title:(text||attachment.name).slice(0,48),messages:[],created:Date.now()};chats.unshift(c);active=c.id;historyView='chats'}
    c.messages.push(message);attached=null;$('attachment').hidden=true;$('input').value='';persist();
  }catch(e){toast(e.message||'Could not attach this file.');return}
  finally{preparing=false;$('send').disabled=false;$('attach').disabled=false;$('input').disabled=false;$('mode').disabled=false}
  ask(c);
}
$('send').onclick=send;$('input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();if(!dictating)send()}});$('newChat').onclick=newChat;$('search').oninput=()=>{openChatMenu=null;renderHistory()};$('settings').onclick=openSettings;$('connectTop').onclick=openSettings;$('closeDialog').onclick=()=>{$('dialog').close()};$('save').onclick=()=>{profile.name=$('name').value.trim()||'Friend';profile.style=$('responseStyle').value;profile.voiceLanguage=$('voiceLanguage').value;setProfile();persist();$('dialog').close()};$('theme').onclick=()=>{profile.dark=!profile.dark;persist();setProfile()};$('toggleNav').onclick=()=>{const shell=document.querySelector('.shell');if(innerWidth<=700)shell.classList.toggle('mobile-open');else shell.classList.toggle('collapsed')};$('closeNav').onclick=closeMobile;$('overlay').onclick=closeMobile;document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();newChat()}});document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{if(busy)return;selectMode(b.dataset.mode);$('input').value=b.dataset.prompt;$('input').focus()});$('mode').onchange=()=>selectMode($('mode').value);$('attach').onclick=()=>$('file').click();$('file').onchange=async()=>{
  const file=$('file').files[0];if(!file)return;
  try{
    const info=files.classify(file);
    const next={name:file.name,size:file.size,...info};
    if(info.type==='media')next.blob=file;
    else next.content=await file.text();
    if(busy||preparing)return toast('Finish the current response first.');
    attached=next;
    const spot=$('attachment');spot.hidden=false;spot.replaceChildren(document.createTextNode(info.label+' · '+file.name+' · '+files.sizeLabel(file.size)+' '));
    const x=document.createElement('button');x.textContent='×';x.setAttribute('aria-label','Remove attachment');x.onclick=()=>{if(preparing)return;attached=null;spot.hidden=true};spot.append(x);
  }catch(e){toast(e.message||'Could not read this file.')}
  finally{$('file').value=''}
};
function populateModelSelect(models,preferredModel){
  const select=$('model');
  select.replaceChildren(...models.map(m=>{const o=document.createElement('option');o.value=m.name;o.textContent=m.displayName||m.name;return o}));
  const remembered=preferredModel&&models.find(m=>m.name===preferredModel);
  const best=remembered||models.find(m=>/flash-lite/.test(m.name))||models.find(m=>/flash/.test(m.name))||models[0];
  selectedModel=best.name;
  profile.selectedModel=best.name;
  profile.selectedModelLabel=best.displayName||best.name;
  select.value=selectedModel;
  select.disabled=false;
  persist();
}
function isNetworkError(err){
  if(navigator.onLine===false)return true;
  const msg=String(err?.message||err||'').toLowerCase();
  return err?.name==='TypeError'||err?.name==='AbortError'||/network|fetch|offline|timeout|failed to fetch|load failed|connection/.test(msg);
}
async function loadBackendModels(token,{preferredModel=profile.selectedModel,silent=false}={}){
  const response=await fetch(BACKEND_URL+'/api/models',{
    headers:{'Authorization':'Bearer '+token}
  });
  let data={};
  try{data=await response.json()}catch{}
  if(!response.ok){
    const err=new Error(data.error?.message||'Unable to load models from backend.');
    err.httpStatus=response.status;
    throw err;
  }
  const models=Array.isArray(data.models)?data.models:[];
  if(!models.length)throw new Error('No compatible text models available.');
  key=token;
  populateModelSelect(models,preferredModel);
  connectionState='connected';
  connectionMessage='Connected to '+selectedModel.replace('models/','')+'.';
  status();
  if(!silent)toast('Connected to Mochi AI.');
}
async function connectFirebaseSession(){
  if(reconnecting||!currentUser||!currentUser.emailVerified)return;
  reconnecting=true;
  try{
    if(profile.selectedModel){
      selectedModel=profile.selectedModel;
      const select=$('model');
      const opt=document.createElement('option');
      opt.value=selectedModel;
      opt.textContent=profile.selectedModelLabel||formatModelName(selectedModel);
      select.replaceChildren(opt);
      select.value=selectedModel;
      select.disabled=false;
    }
    if(navigator.onLine===false){
      connectionState='offline';
      connectionMessage='Signed in. Offline right now — Mochi will reconnect automatically when online.';
      status();
      return;
    }
    connectionState='connecting';
    connectionMessage='Connecting to Mochi AI…';
    status();
    let token=await window.MochiAuth.getIdToken(false);
    if(!token)throw new Error('Could not obtain sign-in token.');
    try{
      await loadBackendModels(token,{preferredModel:profile.selectedModel,silent:true});
    }catch(firstErr){
      if(firstErr?.httpStatus===401){
        token=await window.MochiAuth.getIdToken(true);
        if(token){
          await loadBackendModels(token,{preferredModel:profile.selectedModel,silent:true});
          return;
        }
      }
      throw firstErr;
    }
  }catch(e){
    if(isNetworkError(e)||e?.httpStatus>=500||e?.httpStatus===429){
      connectionState='offline';
      connectionMessage='Could not reach Mochi backend right now — will retry when back online.';
    }else{
      connectionState='error';
      connectionMessage=String(e.message||e).slice(0,200);
    }
    status();
  }finally{
    reconnecting=false;
  }
}
$('disconnectKey').onclick=async()=>{
  if(busy||preparing)return toast('Finish the current response first.');
  if(!confirm('Sign out of Mochi AI? Your saved chats for this account remain on this device.'))return;
  try{
    $('dialog').close();
    await window.MochiAuth.signOut();
    toast('Signed out.');
  }catch{
    toast('Could not sign out right now.');
  }
};
$('model').onchange=()=>{
  selectedModel=$('model').value;
  profile.selectedModel=selectedModel;
  const opt=$('model').selectedOptions?.[0];
  profile.selectedModelLabel=opt?.textContent||selectedModel;
  persist();
  connectionMessage='Connected to '+selectedModel.replace('models/','')+'.';
  status();
};
window.addEventListener('online',()=>{if(currentUser?.emailVerified&&connectionState!=='connected')connectFirebaseSession()});
function handleAuthUser(user){
  if(!user){
    currentUser=null;
    key='';
    hasSavedKey=false;
    selectedModel='';
    chats=[];
    active=null;
    connectionState='disconnected';
    connectionMessage='';
    const select=$('model');
    select.replaceChildren(Object.assign(document.createElement('option'),{textContent:'Sign in to choose a model'}));
    select.disabled=true;
    status();
    render();
    window.MochiAuthUI?.showSignIn();
    return;
  }
  if(!user.emailVerified){
    currentUser=user;
    key='';
    hasSavedKey=false;
    connectionState='disconnected';
    connectionMessage='Please verify your email address.';
    status();
    window.MochiAuthUI?.showVerify(user.email);
    return;
  }
  const switched=!currentUser||currentUser.uid!==user.uid;
  hasSavedKey=true;
  if(switched){
    loadAccountData(user);
    setProfile();
    render();
  }else{
    currentUser=user;
  }
  window.MochiAuthUI?.hide();
  status();
  connectFirebaseSession();
}
window.onMochiAuthVerified=handleAuthUser;async function saveDownload(text,name){
  return window.MochiNative.saveFile(new Blob([text],{type:'application/json'}),name);
}
function resetRestore(){restoreData=null;$('restoreFile').value='';$('restoreSummary').textContent='No file selected.';$('restoreProfile').checked=false;$('restoreProfile').disabled=true;$('restoreBackup').disabled=true}
$('backup').onclick=()=>{if(busy||preparing)return toast('Finish the current response first.');$('dialog').close();resetRestore();$('includeProfile').checked=false;$('backupDialog').showModal()};
$('closeBackup').onclick=()=>{if(!backupProcessing)$('backupDialog').close()};
$('backupDialog').addEventListener('cancel',e=>{if(backupProcessing)e.preventDefault()});
$('downloadBackup').onclick=async()=>{
  if(backupProcessing)return;
  backupProcessing=true;$('downloadBackup').disabled=true;
  try{const data=await backup.create(chats,profile,$('includeProfile').checked);await saveDownload(data,'mochi-backup-'+new Date().toISOString().slice(0,10)+'.json')}
  catch(e){toast(e.message||'Could not create backup.')}
  finally{backupProcessing=false;$('downloadBackup').disabled=false}
};
$('restoreFile').onchange=async()=>{
  const file=$('restoreFile').files[0];restoreData=null;$('restoreBackup').disabled=true;$('restoreProfile').disabled=true;$('restoreProfile').checked=false;
  if(!file){$('restoreSummary').textContent='No file selected.';return}
  if(backupProcessing)return;
  if(file.size>backup.MAX_BYTES){$('restoreSummary').textContent='Backup must be 50 MB or smaller.';return}
  backupProcessing=true;$('restoreSummary').textContent='Checking backup…';$('restoreFile').disabled=true;
  try{
    restoreData=backup.parse(await file.text());
    $('restoreSummary').textContent=restoreData.chats.length+' conversation(s), '+restoreData.attachments.size+' original attachment(s)'+(restoreData.profile?', profile included':'')+(restoreData.missing?' · '+restoreData.missing+' older attachment(s) not included.':'.');
    $('restoreProfile').disabled=!restoreData.profile;$('restoreBackup').disabled=false;
  }catch(e){$('restoreSummary').textContent=e.message||'Invalid backup.'}
  finally{backupProcessing=false;$('restoreFile').disabled=false}
};
$('restoreBackup').onclick=async()=>{
  if(backupProcessing||!restoreData||busy||preparing)return;
  backupProcessing=true;$('restoreBackup').disabled=true;$('restoreFile').disabled=true;
  const stored=[];const previous=JSON.stringify(chats);let nextChats=null;
  try{
    const plan=backup.planRestore(restoreData,chats);
    for(const attachment of plan.media){await files.save(attachment.id,attachment.blob);stored.push(attachment.id)}
    nextChats=[...plan.chats,...chats];
    localStorage.setItem(storageKey('chats'),JSON.stringify(nextChats));
    if($('restoreProfile').checked&&restoreData.profile){
      const nextProfile=backup.profileData(restoreData.profile);nextProfile.memory.enabled=false;
      try{localStorage.setItem(storageKey('profile'),JSON.stringify(nextProfile));profile=nextProfile;setProfile()}
      catch{localStorage.setItem(storageKey('chats'),previous);throw new Error('Not enough browser storage to restore preferences.')}
    }
    chats=nextChats;resetRestore();$('backupDialog').close();render();toast('Restored '+plan.chats.length+' chat(s); skipped '+plan.skipped+' matching chat(s).');
  }catch(e){for(const id of stored)await files.remove(id).catch(()=>{});$('restoreSummary').textContent=e.message||'Unable to restore backup.';$('restoreBackup').disabled=false}
  finally{backupProcessing=false;$('restoreFile').disabled=false}
};
$('export').onclick=async()=>{try{await saveDownload(JSON.stringify(chats,null,2),'mochi-conversations.json')}catch(e){toast(e.message||'Export failed.')}};$('clear').onclick=()=>{if(busy||preparing)return toast('Finish the current response first.');if(confirm('Delete all saved conversations (including archived chats) and attachments from this browser?')){files.clear().catch(()=>toast('Attachment storage could not be cleared.'));chats=[];active=null;openChatMenu=null;persist();render();toast('History cleared')}};if(!voice.canDictate){$('mic').title='Voice dictation unavailable in this browser';$('mic').classList.add('unsupported')}setProfile();status();render();window.MochiAuthUI?.showLoading();window.MochiAuth?.onAuthStateChange(handleAuthUser);
