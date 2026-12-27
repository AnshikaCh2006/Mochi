/* Each mode uses the same connected Gemini model, with different instructions. */
(function(){
  'use strict';
  const modes = {
    quick: {
      label:'Quick Chat', icon:'✦', placeholder:'Ask Mochi anything...',
      instruction:'Answer everyday questions in a warm, clear, direct way. Give practical next steps when helpful. Ask a clarifying question only when needed.'
    },
    study: {
      label:'Study Buddy', icon:'◈', placeholder:'What would you like to learn today?',
      instruction:'Act as a patient study tutor. Match the learner’s level, explain one concept at a time with an example, and use clear headings. For practice questions, support active recall and let the learner attempt them before revealing answers when appropriate. Offer a short recap or quiz if useful.'
    },
    code: {
      label:'Coding Assistant', icon:'⌘', placeholder:'Paste code or describe what you want to build...',
      instruction:'Act as a practical software development partner. Use the requested language and framework, explain fixes, and provide runnable, well-formatted code when useful. Consider edge cases, testing, and security. Do not claim you ran or tested code unless actually verified.'
    },
    creative: {
      label:'Creative Mode', icon:'✎', placeholder:'What should we create together?',
      instruction:'Act as a creative collaborator for writing, ideas and brainstorming. Match the desired voice and audience. Offer distinct, original options and concrete drafts, and avoid inventing factual details when writing for real-world use.'
    },
    deep: {
      label:'Deep Think', icon:'◎', placeholder:'Describe the problem you want to work through...',
      instruction:'Approach complex questions carefully. Identify material assumptions, consider viable alternatives, check calculations and consistency, and flag uncertainty. Give a clear conclusion supported by concise, useful explanations; do not fabricate evidence or promise verification you have not performed.'
    }
  };
  const get = id => Object.prototype.hasOwnProperty.call(modes,id) ? modes[id] : modes.quick;
  const valid = id => Object.prototype.hasOwnProperty.call(modes,id) ? id : 'quick';
  const systemPrompt = (id,style) => 'You are Mochi, a helpful personal AI assistant. Be accurate, clear, honest, and respect privacy. Use Markdown for readable formatting when appropriate. Active mode: '+get(id).label+'. '+get(id).instruction+' Preferred response style: '+(style||'Balanced')+'.';
  window.MochiModes = {modes,get,valid,systemPrompt};
})();
