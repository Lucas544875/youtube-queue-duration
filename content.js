(() => {
  'use strict';

  const BADGE_CLASS = 'yqd-badge';
  const badgeByPanel = new WeakMap();

  // "M:SS" / "H:MM:SS" / "SS" -> 秒。パースできなければ null。
  function parseDuration(text) {
    if (!text) return null;
    const t = text.replace(/\s+/g, '');
    if (!t) return null;
    const parts = t.split(':');
    if (parts.length === 0 || parts.length > 3) return null;
    let seconds = 0;
    for (const p of parts) {
      if (p === '' || !/^\d+$/.test(p)) return null;
      seconds = seconds * 60 + Number(p);
    }
    return seconds;
  }

  // 秒 -> "M:SS" / "H:MM:SS"
  function formatDuration(totalSeconds) {
    if (!isFinite(totalSeconds) || totalSeconds < 0) totalSeconds = 0;
    totalSeconds = Math.floor(totalSeconds);
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  function getMainVideo() {
    return (
      document.querySelector('#movie_player video.html5-main-video') ||
      document.querySelector('#movie_player video') ||
      document.querySelector('video.html5-main-video')
    );
  }

  // 再生中の動画の尺。MSE の video.duration は読み込み途中で
  // 暫定値（例: 36000 秒 = 10:00:00）になることがあるため、
  // プレーヤー API の getDuration() を優先し、極端な値は無視する。
  function getPlayingDuration(video) {
    const player = document.querySelector('#movie_player');
    const candidates = [];
    if (player && typeof player.getDuration === 'function') {
      try {
        candidates.push(player.getDuration());
      } catch (e) {}
    }
    if (video) candidates.push(video.duration);
    for (const d of candidates) {
      if (isFinite(d) && d > 0 && d < 36000) return d;
    }
    return null;
  }

  function getItemDurationText(item) {
    const selectors = [
      'ytd-thumbnail-overlay-time-status-renderer #text',
      '#text.ytd-thumbnail-overlay-time-status-renderer',
      '.badge-shape-wiz__text',
      'yt-thumbnail-badge-view-model .yt-badge-shape__text',
      '.yt-badge-shape__text',
      'badge-shape .yt-core-attributed-string',
      '#time-status #text',
      'ytd-thumbnail-overlay-time-status-renderer',
    ];
    for (const sel of selectors) {
      for (const el of item.querySelectorAll(sel)) {
        const text = el.textContent;
        if (parseDuration(text) != null) return text;
      }
    }
    // フォールバック: サムネイル内の全要素から時間表記のテキストを探す
    const thumb = item.querySelector('#thumbnail') || item;
    for (const el of thumb.querySelectorAll('*')) {
      if (el.children.length > 0) continue;
      const text = el.textContent;
      if (text && /^\s*\d{1,2}(:\d{2}){1,2}\s*$/.test(text)) return text;
    }
    // aria-label（例: "12:34"）を持つ要素
    for (const el of thumb.querySelectorAll('[aria-label]')) {
      const label = el.getAttribute('aria-label');
      if (label && /^\s*\d{1,2}(:\d{2}){1,2}\s*$/.test(label)) return label;
    }
    return null;
  }

  function computePanel(panel) {
    const items = Array.from(
      panel.querySelectorAll('ytd-playlist-panel-video-renderer')
    );
    if (!items.length) return null;

    // 再生中の項目を特定（selected 属性 → now-playing オーバーレイの順で判定）
    let selectedIndex = items.findIndex((it) => it.hasAttribute('selected'));
    if (selectedIndex < 0) {
      selectedIndex = items.findIndex((it) =>
        it.querySelector('ytd-thumbnail-overlay-now-playing-renderer')
      );
    }

    const video = getMainVideo();
    const durations = items.map((it) => parseDuration(getItemDurationText(it)));

    // 再生中の項目はバッジが「再生中」表示になり時間を読めないため、
    // プレーヤーの動画尺で補完する。
    if (selectedIndex >= 0 && durations[selectedIndex] == null) {
      durations[selectedIndex] = getPlayingDuration(video);
    }

    let total = 0;
    let unknownCount = 0;
    for (const d of durations) {
      if (d == null) unknownCount++;
      else total += d;
    }

    let played = 0;
    if (selectedIndex >= 0) {
      for (let i = 0; i < selectedIndex; i++) {
        if (durations[i] != null) played += durations[i];
      }
      if (video && isFinite(video.currentTime)) played += video.currentTime;
    }
    played = Math.max(0, Math.min(played, total));

    return {
      total,
      played,
      unknownCount,
      count: items.length,
      selectedIndex,
    };
  }

  function buildBadge() {
    const badge = document.createElement('div');
    badge.className = BADGE_CLASS;
    badge.innerHTML =
      '<div class="yqd-main">' +
      '<span class="yqd-played">0:00</span>' +
      '<span class="yqd-sep">/</span>' +
      '<span class="yqd-total">0:00</span>' +
      '<span class="yqd-pct">0%</span>' +
      '</div>' +
      '<div class="yqd-progress"><div class="yqd-bar"></div></div>' +
      '<div class="yqd-sub"></div>';
    return badge;
  }

  function ensureBadge(panel) {
    let badge = badgeByPanel.get(panel);
    if (badge && badge.isConnected) return badge;

    badge = buildBadge();
    const header =
      panel.querySelector('#header-contents') ||
      panel.querySelector('#header') ||
      panel;
    header.appendChild(badge);
    badgeByPanel.set(panel, badge);
    return badge;
  }

  function render(panel) {
    const data = computePanel(panel);
    if (!data) return;

    const badge = ensureBadge(panel);
    const remaining = Math.max(data.total - data.played, 0);
    const pct = data.total > 0 ? Math.round((data.played / data.total) * 100) : 0;

    badge.querySelector('.yqd-played').textContent = formatDuration(data.played);
    badge.querySelector('.yqd-total').textContent = formatDuration(data.total);
    badge.querySelector('.yqd-pct').textContent = `${pct}%`;
    badge.querySelector('.yqd-bar').style.width = `${pct}%`;

    let sub = `残り ${formatDuration(remaining)} ・ ${data.count} 本`;
    if (data.unknownCount > 0) sub += ` ・ 時間不明 ${data.unknownCount} 本`;
    badge.querySelector('.yqd-sub').textContent = sub;
  }

  function tick() {
    const panels = document.querySelectorAll('ytd-playlist-panel-renderer');
    panels.forEach(render);
  }

  // 1秒ごとに更新（経過時間の反映＋キュー変化への追従）。
  setInterval(tick, 1000);
  document.addEventListener('yt-navigate-finish', tick);
  window.addEventListener('load', tick);
  tick();
})();
