/* Small, dependency-free Markdown renderer. All untrusted content is inserted
   as text nodes; raw HTML is never interpreted. */
(function () {
  'use strict';
  const el = (tag, cls, content) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (content !== undefined) n.textContent = content;
    return n;
  };
  const allowedHref = (href) => {
    try {
      const url = new URL(href);
      return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  };
  function inline(parent, value, depth = 0) {
    if (depth > 12) { parent.append(document.createTextNode(value)); return; }
    const pattern = /\\([*_`~\[\]\\])|(`+)([^\n]+?)\2|\[([^\]\n]+)\]\(([^\s)]+)\)|(\*\*|__)(?=\S)(.+?\S)\6|~~(?=\S)(.+?\S)~~|(\*|_)(?=\S)([^\n]+?\S)\9/g;
    let last = 0, match;
    while ((match = pattern.exec(value)) !== null) {
      if (match.index > last) parent.append(document.createTextNode(value.slice(last, match.index)));
      if (match[1]) parent.append(document.createTextNode(match[1]));
      else if (match[2]) parent.append(el('code', 'md-inline-code', match[3]));
      else if (match[4]) {
        const href = allowedHref(match[5]);
        if (href) {
          const node = el('a'); node.href = href; node.rel = 'noopener noreferrer'; node.target = '_blank';
          inline(node, match[4], depth + 1); parent.append(node);
        } else parent.append(document.createTextNode(match[0]));
      } else {
        const node = el(match[6] ? 'strong' : match[8] ? 's' : 'em');
        inline(node, match[7] || match[8] || match[10], depth + 1);
        parent.append(node);
      }
      last = pattern.lastIndex;
    }
    if (last < value.length) parent.append(document.createTextNode(value.slice(last)));
  }
  const heading = /^\s{0,3}(#{1,6})\s+(.+)$/;
  const fence = /^\s{0,3}(`{3,}|~{3,})\s*([^\s]*)\s*$/;
  const listLine = /^(\s*)([-+*]|\d+[.)])\s+(.+)$/;
  const hr = /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/;
  const split = line => line.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g,'|'));
  const tableSep = line => line && line.includes('|') && split(line).every(c => /^:?-{3,}:?$/.test(c));
  const tableStart = (lines,i) => lines[i]?.includes('|') && tableSep(lines[i+1]);
  const boundary = (lines,i) => !lines[i]?.trim() || heading.test(lines[i]) || fence.test(lines[i]) || hr.test(lines[i]) || listLine.test(lines[i]) || /^\s*>/.test(lines[i]) || tableStart(lines,i);
  function codeBlock(text, lang) {
    const wrap = el('div','md-codeblock');
    const head = el('div','md-codebar');
    head.append(el('span','',lang || 'Code'));
    const copy = el('button','md-code-copy','Copy code'); copy.type = 'button';
    copy.addEventListener('click', async () => {
      try { await window.MochiNative.copyText(text); copy.textContent = 'Copied!'; }
      catch { copy.textContent = 'Select code to copy'; }
      setTimeout(() => copy.textContent = 'Copy code', 1800);
    });
    head.append(copy);
    const pre = el('pre'), code = el('code','',text);
    pre.append(code); wrap.append(head,pre); return wrap;
  }
  function parseList(lines,start) {
    const first = lines[start].match(listLine);
    const indent = first[1].length, ordered = /^\d/.test(first[2]), list = el(ordered ? 'ol' : 'ul');
    if (ordered) list.start = parseInt(first[2],10);
    let i = start;
    while (i < lines.length) {
      const item = lines[i].match(listLine);
      if (!item || item[1].length !== indent || /^\d/.test(item[2]) !== ordered) break;
      const li = el('li'); let body = item[3];
      const task = body.match(/^\[([ xX])\]\s+(.+)/);
      if (task) {
        const check = el('input'); check.type = 'checkbox'; check.disabled = true; check.checked = task[1].toLowerCase() === 'x';
        check.setAttribute('aria-label', check.checked ? 'Completed task' : 'Incomplete task');
        li.append(check,document.createTextNode(' ')); body = task[2];
      }
      inline(li,body); i++;
      while (i < lines.length) {
        const nested = lines[i].match(listLine);
        if (nested && nested[1].length > indent) {
          const result = parseList(lines,i); li.append(result.node); i = result.next; continue;
        }
        if (!nested && lines[i].trim() && (lines[i].match(/^\s*/)[0].length > indent)) {
          li.append(document.createTextNode(' ')); inline(li,lines[i].trim()); i++; continue;
        }
        break;
      }
      list.append(li);
    }
    return { node:list, next:i };
  }
  function render(text, target) {
    const lines = String(text ?? '').replace(/\r\n?/g,'\n').split('\n');
    let i = 0; target.replaceChildren();
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      const opening = line.match(fence);
      if (opening) {
        const blocks = [], marker = opening[1]; i++;
        while (i < lines.length && !(lines[i].trim().startsWith(marker) && lines[i].trim().split('').every(c => c === marker[0]))) blocks.push(lines[i++]);
        if (i < lines.length) i++;
        target.append(codeBlock(blocks.join('\n'),opening[2])); continue;
      }
      const h = line.match(heading);
      if (h) { const node = el('h'+h[1].length); inline(node,h[2].replace(/\s+#+\s*$/,'')); target.append(node); i++; continue; }
      if (hr.test(line)) { target.append(el('hr')); i++; continue; }
      if (tableStart(lines,i)) {
        const headers = split(line), alignment = split(lines[i+1]);
        const wrap = el('div','md-table-scroll'), table = el('table'), thead = el('thead'), tr = el('tr'), tbody = el('tbody');
        const cells = (row, values, tag) => headers.forEach((_,j) => {
          const cell = el(tag); inline(cell,values[j] || '');
          if (/^:.*:$/.test(alignment[j]||'')) cell.className='md-center';
          else if (/:$/.test(alignment[j]||'')) cell.className='md-right';
          if (tag==='th') cell.scope='col'; row.append(cell);
        });
        cells(tr,headers,'th'); thead.append(tr); table.append(thead); i+=2;
        while (i < lines.length && lines[i].trim() && lines[i].includes('|') && !heading.test(lines[i])) {
          const row = el('tr'); cells(row,split(lines[i]),'td'); tbody.append(row); i++;
        }
        table.append(tbody); wrap.append(table); target.append(wrap); continue;
      }
      if (listLine.test(line)) { const result = parseList(lines,i); target.append(result.node); i=result.next; continue; }
      if (/^\s*>/.test(line)) {
        const quote = [], node = el('blockquote');
        while (i<lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/,''));
        render(quote.join('\n'),node); target.append(node); continue;
      }
      const para = el('p'); inline(para,line.trim()); i++;
      while (i < lines.length && !boundary(lines,i)) {
        para.append(document.createTextNode(' ')); inline(para,lines[i++].trim());
      }
      target.append(para);
    }
  }
  window.MochiMarkdown = { render };
})();
