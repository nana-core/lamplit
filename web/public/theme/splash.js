(function () {
  var theme, m = /[?&]theme=(pink|plain|white)\b/.exec(location.search);
  if (m) { try { localStorage.setItem('dd-theme', m[1]); } catch (e) {  } }
  try { if (!m && !localStorage.getItem('dd-white-again')) { localStorage.setItem('dd-white-again', '1'); localStorage.setItem('dd-white-on', '1'); localStorage.setItem('dd-theme', 'white'); } } catch (e) {  }
  try { if (!m && !localStorage.getItem('dd-white-on')) { localStorage.setItem('dd-theme', 'white'); localStorage.setItem('dd-white-on', '1'); } } catch (e) {  }
  try { theme = localStorage.getItem('dd-theme'); } catch (e) { theme = m ? m[1] : 'white'; }
  if (!theme) theme = 'white';
  if (theme === 'plain') return;
  var white = theme === 'white';
  document.documentElement.setAttribute('data-shell', white ? 'white' : 'pink');
  try { if (localStorage.getItem('dd-pink-night') === '1') document.documentElement.setAttribute('data-night', ''); } catch (e) {  }
})();
