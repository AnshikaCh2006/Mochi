/* Browser speech APIs: no audio is stored by Mochi. */
(function(){
  'use strict';
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const canDictate=typeof Recognition==='function';
  const canSpeak=!!window.speechSynthesis&&typeof window.SpeechSynthesisUtterance==='function';
  let recognition=null,reading=null,readGeneration=0;
  function dictate({language,onText,onState,onError}){
    if(!canDictate){onError('Voice dictation is not supported by this browser.');return false}
    if(recognition)return false;
    const r=new Recognition();recognition=r;r.lang=language;r.continuous=true;r.interimResults=true;
    r.onstart=()=>{if(recognition===r)onState(true)};
    r.onresult=event=>{
      if(recognition!==r)return;
      const pieces=[];
      for(let i=0;i<event.results.length;i++)pieces.push(event.results[i][0].transcript);
      onText(pieces.join(' ').replace(/\s+/g,' ').trim());
    };
    r.onerror=e=>{
      if(recognition!==r)return;
      const friendly={'not-allowed':'Microphone permission was not granted.','audio-capture':'No microphone is available.','no-speech':'No speech detected. Try again.','network':'The browser speech service is unavailable.','aborted':''};
      if(e.error!=='aborted')onError(friendly[e.error]||'Voice dictation could not start.');
    };
    r.onend=()=>{if(recognition===r){recognition=null;onState(false)}};
    try{r.start();onState(true);return true}catch(e){recognition=null;onError(e.message||'Could not start dictation.');onState(false);return false}
  }
  function stopDictation(cancel=false){
    if(!recognition)return false;
    const r=recognition;
    try{if(cancel){recognition=null;r.abort()}else r.stop();return true}catch{recognition=null;return false}
  }
  function plainText(s){
    return String(s).replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g,'Code block shown on screen.').replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/^\s{0,3}#{1,6}\s+/gm,'').replace(/[*_~`]/g,'').replace(/^\s*[-+]\s+/gm,'').replace(/\|/g,' ').replace(/\s+/g,' ').trim();
  }
  function speak(text,language,onState,onError){
    if(!canSpeak){onError('Read aloud is not supported by this browser.');return false}
    stopSpeaking();const generation=++readGeneration;
    const clean=plainText(text);
    if(!clean){onError('There is no text to read.');return false}
    const chunks=clean.match(/.{1,350}(?:\s|$)|.{1,350}/g)||[clean];let i=0;
    reading={onState};onState(true);
    function finish(){if(generation!==readGeneration)return;const current=reading;reading=null;current?.onState(false)}
    function next(){
      if(generation!==readGeneration)return;
      if(i>=chunks.length){finish();return}
      const u=new SpeechSynthesisUtterance(chunks[i++]);
      u.lang=/[\u0900-\u097f]/.test(clean)?'hi-IN':language;
      u.onend=next;
      u.onerror=e=>{if(generation===readGeneration){finish();if(e.error!=='canceled'&&e.error!=='interrupted')onError('Could not play this answer. Check your browser audio settings.')}};
      try{window.speechSynthesis.speak(u)}catch{finish();onError('Could not read this answer aloud.')}
    }
    next();return true;
  }
  function stopSpeaking(){
    readGeneration++;
    const previous=reading;reading=null;
    if(canSpeak)window.speechSynthesis.cancel();
    previous?.onState(false);
  }
  window.MochiVoice={canDictate,canSpeak,dictate,stopDictation,speak,stopSpeaking,plainText};
})();
