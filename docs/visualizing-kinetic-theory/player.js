(() => {
  'use strict';
  const player = document.getElementById('air');
  const overlay = document.querySelector('.play');
  const jumps = [...document.querySelectorAll('.jump')];
  const download = document.getElementById('download');
  const message = document.getElementById('status');
  // the film lies next to this script, so the page can be in any folder
  const folder = new URL('film/', document.currentScript.src).href;
  const source = folder + 'air.m3u8';
  let hls, started = false, pending = null, fileURL, useFile = false;

  // The HLS VOD contains a single fMP4 stream. Its initialization section
  // followed by the ordered fragments is also a complete downloadable MP4.
  async function assemble() {
    if (fileURL) return fileURL;
    async function read(url) {
      const response = await fetch(url);
      if (!response.ok) throw new Error('Media unavailable');
      return response;
    }
    const list = await (await read(source)).text();
    const parts = ['init.mp4', ...list.split(/\r?\n/).filter(s => /^part-\d+\.m4s$/.test(s))];
    if (parts.length < 2 || !list.includes('#EXT-X-ENDLIST')) throw new Error('Incomplete playlist');
    const chunks = [];
    let cursor = 0;
    async function worker() {
      while (cursor < parts.length) {
        const i = cursor++;
        chunks[i] = await (await read(folder + parts[i])).blob();
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    const movie = new Blob(chunks, {type: 'video/mp4'});
    if (movie.size !== 46701048) throw new Error('Incomplete film');
    fileURL = URL.createObjectURL(movie);
    return fileURL;
  }
  download.addEventListener('click', async () => {
    download.disabled = true;
    message.textContent = 'Preparing the film for download…';
    try {
      const link = document.createElement('a');
      link.download = 'Why-Doesnt-Air-Hurt.mp4';
      link.href = await assemble();
      document.body.appendChild(link);
      link.click();
      link.remove();
      message.textContent = '';
    } catch {
      message.textContent = 'The download was interrupted. Please try again.';
    } finally { download.disabled = false; }
  });

  function streamError() {
    message.textContent = 'Streaming paused. Press play to load the complete film or use the download link.';
    if (hls) { hls.destroy(); hls = null; }
    useFile = true;
    overlay.hidden = false;
  }
  if (player.canPlayType('application/vnd.apple.mpegurl') && /Apple/.test(navigator.vendor)) {
    player.src = source;
  } else if (window.Hls && Hls.isSupported()) {
    hls = new Hls({autoStartLoad: false, maxBufferLength: 24, backBufferLength: 20});
    hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) streamError(); });
    hls.loadSource(source);
    hls.attachMedia(player);
  } else if (player.canPlayType('application/vnd.apple.mpegurl')) {
    player.src = source;
  } else {
    useFile = true;
  }
  overlay.hidden = false;
  player.controls = false;
  function start() {
    overlay.hidden = true;
    player.controls = true;
    if (hls && !started) {
      started = true;
      hls.startLoad(pending ?? 0);
    }
  }
  function seek() {
    if (pending !== null && player.readyState > 0) {
      const time = pending;
      pending = null;
      player.currentTime = time;
    }
  }
  player.addEventListener('loadedmetadata', seek);
  player.addEventListener('play', start);
  player.addEventListener('ended', () => { overlay.hidden = false; });
  player.addEventListener('error', () => { if (!useFile && !hls) streamError(); });
  async function play(seconds) {
    pending = seconds ?? null;
    message.textContent = '';
    start();
    if (player.getBoundingClientRect().top < 0 || player.getBoundingClientRect().bottom > innerHeight) {
      player.scrollIntoView({block:'center'});
    }
    try {
      if (useFile) {
        message.textContent = 'Loading the complete film…';
        player.src = await assemble();
        message.textContent = '';
      }
      seek();
      await player.play();
    } catch (error) {
      if (error.name !== 'AbortError') {
        overlay.hidden = false;
        message.textContent = 'Select play again or download the film to watch it offline.';
      }
    }
  }
  overlay.addEventListener('click', () => { play(); player.focus({preventScroll:true}); });
  document.querySelectorAll('[data-seconds]').forEach(button =>
    button.addEventListener('click', () => play(Number(button.dataset.seconds))));
  function updateChapter() {
    const active = jumps.filter(button => Number(button.dataset.seconds) <= player.currentTime).pop();
    for (const button of jumps) {
      if (button === active) button.setAttribute('aria-current','time');
      else button.removeAttribute('aria-current');
    }
  }
  player.addEventListener('timeupdate', updateChapter);
  player.addEventListener('seeked', updateChapter);
})();
