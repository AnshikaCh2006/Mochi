/* Mochi AI cold-launch animated splash screen (100% local inline SVG + CSS). */
(function () {
  'use strict';

  var STORAGE_KEY = 'mochi.splashPlayed';
  try {
    if (sessionStorage.getItem(STORAGE_KEY) === '1') {
      syncBarsAfterSplash();
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, '1');
  } catch (_) {
    // If sessionStorage is unavailable, still play once per document load.
  }

  function isDarkProfile() {
    try {
      var p = JSON.parse(localStorage.getItem('lumi.profile') || '{}');
      return p && p.dark === true;
    } catch (_) {
      return false;
    }
  }

  function syncBarsAfterSplash() {
    if (window.MochiNative && typeof window.MochiNative.setSystemBars === 'function') {
      window.MochiNative.setSystemBars({ dark: isDarkProfile(), splash: false });
    }
  }

  if (window.MochiNative && typeof window.MochiNative.setSystemBars === 'function') {
    window.MochiNative.setSystemBars({ dark: false, splash: true });
  }

  var overlay = document.createElement('div');
  overlay.id = 'mochiSplash';
  overlay.className = 'mochi-splash';
  overlay.setAttribute('aria-hidden', 'true');

  overlay.innerHTML = [
    '<div class="ms-stage">',
    '  <div class="ms-hearts">',
    '    <svg class="ms-heart ms-h1" viewBox="0 0 24 24" width="22" height="22">',
    '      <path fill="#FF8DB3" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
    '    </svg>',
    '    <svg class="ms-heart ms-h2" viewBox="0 0 24 24" width="17" height="17">',
    '      <path fill="#FFB2CC" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
    '    </svg>',
    '    <svg class="ms-heart ms-h3" viewBox="0 0 24 24" width="15" height="15">',
    '      <path fill="#F46B98" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
    '    </svg>',
    '    <svg class="ms-heart ms-h4" viewBox="0 0 24 24" width="19" height="19">',
    '      <path fill="#FF9DC0" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>',
    '    </svg>',
    '  </div>',
    '  <div class="ms-shadow"></div>',
    '  <div class="ms-plum-wrap">',
    '    <svg class="ms-plum-svg" viewBox="0 0 220 220" width="196" height="196" xmlns="http://www.w3.org/2000/svg">',
    '      <defs>',
    '        <linearGradient id="msPlumGrad" x1="0%" y1="0%" x2="0%" y2="100%">',
    '          <stop offset="0%" stop-color="#FFE0EB"/>',
    '          <stop offset="68%" stop-color="#FFC6DB"/>',
    '          <stop offset="100%" stop-color="#F7AAC7"/>',
    '        </linearGradient>',
    '        <radialGradient id="msCherryGrad" cx="35%" cy="32%" r="65%">',
    '          <stop offset="0%" stop-color="#FF7A8E"/>',
    '          <stop offset="55%" stop-color="#E6415D"/>',
    '          <stop offset="100%" stop-color="#BC2440"/>',
    '        </radialGradient>',
    '      </defs>',
    '      <!-- Baby-pink rounded plum character -->',
    '      <g class="ms-plum-body">',
    '        <path d="M110 82 C102 82 95 79 84 79 C50 79 28 107 28 140 C28 176 58 197 110 197 C162 197 192 176 192 140 C192 107 170 79 136 79 C125 79 118 82 110 82 Z"',
    '              fill="url(#msPlumGrad)" stroke="#4F2A32" stroke-width="5.5" stroke-linejoin="round"/>',
    '        <!-- Soft lower belly highlight shade -->',
    '        <path d="M40 156 C54 182 78 192 110 192 C142 192 166 182 180 156 C168 171 142 180 110 180 C78 180 52 171 40 156 Z"',
    '              fill="#F29FBE" opacity="0.55"/>',
    '        <!-- Subtle plum crown dimple -->',
    '        <path d="M97 86 C104 92 116 92 123 86" fill="none" stroke="#4F2A32" stroke-width="4" stroke-linecap="round" opacity="0.72"/>',
    '        <!-- Glossy left highlight -->',
    '        <ellipse cx="64" cy="112" rx="11" ry="6.5" transform="rotate(-34 64 112)" fill="#FFFFFF" opacity="0.88"/>',
    '        <circle cx="51" cy="126" r="3.6" fill="#FFFFFF" opacity="0.8"/>',
    '        <!-- Rosy blush cheeks -->',
    '        <ellipse class="ms-blush" cx="69" cy="152" rx="11.5" ry="6.8" fill="#F285AC"/>',
    '        <ellipse class="ms-blush" cx="151" cy="152" rx="11.5" ry="6.8" fill="#F285AC"/>',
    '        <!-- Open eyes -->',
    '        <g class="ms-eyes-open">',
    '          <circle cx="83" cy="138" r="7.4" fill="#4F2A32"/>',
    '          <circle cx="80.5" cy="135.2" r="2.5" fill="#FFFFFF"/>',
    '          <circle cx="137" cy="138" r="7.4" fill="#4F2A32"/>',
    '          <circle cx="134.5" cy="135.2" r="2.5" fill="#FFFFFF"/>',
    '        </g>',
    '        <!-- Blinking happy eyes -->',
    '        <g class="ms-eyes-blink">',
    '          <path d="M74.5 139 Q83 130.5 91.5 139" fill="none" stroke="#4F2A32" stroke-width="5" stroke-linecap="round"/>',
    '          <path d="M128.5 139 Q137 130.5 145.5 139" fill="none" stroke="#4F2A32" stroke-width="5" stroke-linecap="round"/>',
    '        </g>',
    '        <!-- Initial gentle mouth -->',
    '        <path class="ms-mouth-calm" d="M104 147 Q110 152 116 147" fill="none" stroke="#4F2A32" stroke-width="4.2" stroke-linecap="round"/>',
    '        <!-- Big happy smile -->',
    '        <path class="ms-mouth-smile" d="M97 146 Q110 163 123 146" fill="none" stroke="#4F2A32" stroke-width="4.6" stroke-linecap="round"/>',
    '      </g>',
    '      <!-- Falling cherry with stem & leaf -->',
    '      <g class="ms-cherry">',
    '        <!-- Stem -->',
    '        <path d="M110 47 C112 31 120 20 131 16" fill="none" stroke="#5E353A" stroke-width="4.6" stroke-linecap="round"/>',
    '        <!-- Leaf -->',
    '        <path d="M116 33 C122 21 137 18 144 26 C137 36 123 39 116 33 Z" fill="#9BD17B" stroke="#4F2A32" stroke-width="3.6" stroke-linejoin="round"/>',
    '        <path d="M119 32 C126 29 133 27 139 27" fill="none" stroke="#5D8F47" stroke-width="2" stroke-linecap="round"/>',
    '        <!-- Cherry fruit -->',
    '        <circle cx="110" cy="64" r="20.5" fill="url(#msCherryGrad)" stroke="#4F2A32" stroke-width="4.8"/>',
    '        <!-- Cherry highlight -->',
    '        <ellipse cx="102" cy="57" rx="5.5" ry="3.6" transform="rotate(-30 102 57)" fill="#FFFFFF" opacity="0.88"/>',
    '        <circle cx="97" cy="66" r="2.1" fill="#FFFFFF" opacity="0.72"/>',
    '      </g>',
    '    </svg>',
    '  </div>',
    '  <div class="ms-wordmark">Mochi<span>.</span></div>',
    '</div>'
  ].join('');

  document.body.appendChild(overlay);

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var exitAt = reduced ? 320 : 1720;
  var removeAt = reduced ? 650 : 2080;

  setTimeout(function () {
    overlay.classList.add('ms-exit');
    syncBarsAfterSplash();
  }, exitAt);

  setTimeout(function () {
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
  }, removeAt);
})();
