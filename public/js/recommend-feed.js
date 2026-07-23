/**
 * Mineradio Recommend Feed
 * 首页推荐瀑布流 — 独立模块
 * 替换原施工占位卡片
 */
(function () {
  'use strict';

  const API = '/api/discover/feed';
  const CACHE_KEY = 'mineradio_feed_cache';
  const CACHE_TTL = 30 * 60 * 1000; // 30 分钟

  let feedData = [];
  let feedLoaded = false;
  let feedLoading = false;
  let feedError = null;

  // ──────────── 状态 ────────────
  const state = {
    loggedIn: false,
    user: null,
    scrollPos: 0,
  };

  // ──────────── DOM refs ────────────
  let root, scroller, loadingEl, emptyEl, errorEl;

  // ──────────── 工具 ────────────
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function escapeHtml(s) { return String(s || '').replace(/[&<>"']/g, function (m) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]; }); }

  // ──────────── 缓存 ────────────
  function cacheGet() {
    try { var raw = localStorage.getItem(CACHE_KEY); return raw ? JSON.parse(raw) : null; } catch (_) { return null; }
  }
  function cacheSet(data) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data })); } catch (_) { }
  }
  function cacheRead() {
    var entry = cacheGet();
    if (entry && entry.data && entry.data.length && (Date.now() - entry.ts < CACHE_TTL)) return entry.data;
    return null;
  }

  // ──────────── API ────────────
  async function fetchFeed() {
    var cached = cacheRead();
    if (cached && cached.length) {
      feedData = cached;
      return cached;
    }
    var resp = await fetch(API);
    if (!resp.ok) throw new Error('Feed API error ' + resp.status);
    var json = await resp.json();
    var songs = (json && json.songs) || [];
    if (songs.length) cacheSet(songs);
    return songs;
  }

  // ──────────── 加载逻辑 ────────────
  async function loadFeed(force) {
    if (feedLoading) return;
    if (feedLoaded && !force) return;
    feedLoading = true;
    feedError = null;
    renderLoading(true);

    try {
      feedData = await fetchFeed();
      feedLoaded = true;
      state.loggedIn = !!feedData.length;
      window.__feedData = feedData;
      render();
    } catch (err) {
      feedError = err.message || '加载失败';
      renderError();
    } finally {
      feedLoading = false;
      renderLoading(false);
    }
  }

  // ──────────── 渲染 ────────────
  function buildDOM() {
    if (!root) return;

    var html = '';
    html += '<div class="rf-header"><span class="rf-header-icon">🎵</span><span class="rf-header-title">为你推荐</span>';
    if (feedData.length) html += '<span class="rf-header-count">' + feedData.length + ' 首</span>';
    html += '</div>';

    html += '<div class="rf-scroller" id="rf-scroller">';
    if (feedData.length) {
      for (var i = 0; i < feedData.length; i++) {
        var song = feedData[i];
        var cover = song.cover || song.albumCover || '';
        var name = escapeHtml(song.name || '未知歌曲');
        var artist = escapeHtml(song.artist || song.singer || '未知歌手');
        html += '<div class="rf-card" data-index="' + i + '" title="' + name + ' — ' + artist + '">';
        html += '<div class="rf-card-cover' + (cover ? ' has-cover' : '') + '"' + (cover ? ' style="background-image:url(' + escapeHtml(cover) + ')"' : '') + '>';
        if (!cover) html += '<div class="rf-card-cover-fallback"></div>';
        html += '<div class="rf-card-play"><svg viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg></div>';
        html += '</div>';
        html += '<div class="rf-card-name">' + name + '</div>';
        html += '<div class="rf-card-artist">' + artist + '</div>';
        html += '</div>';
      }
    }
    html += '</div>';

    // 渐变遮罩
    html += '<div class="rf-fade-left"></div><div class="rf-fade-right"></div>';

    // 滚动指示器
    if (feedData.length > 3) {
      html += '<div class="rf-indicator" id="rf-indicator"></div>';
    }

    root.innerHTML = html;

    // rebind refs
    scroller = document.getElementById('rf-scroller');
    bindEvents();
    updateIndicator();
  }

  function renderLoading(show) {
    if (!root) return;
    if (show) {
      root.innerHTML = '<div class="rf-loading"><div class="rf-loading-spinner"></div><span>正在发现好歌...</span></div>';
    }
  }

  function renderEmpty() {
    if (!root) return;
    root.innerHTML = '<div class="rf-empty"><span class="rf-empty-icon">🎧</span><p>登录网易云音乐后<br>获取专属每日推荐</p><button class="rf-empty-btn" onclick="document.querySelector(\'.home-chip\')?.click()">去登录</button></div>';
  }

  function renderError() {
    if (!root) return;
    root.innerHTML = '<div class="rf-error"><span class="rf-error-icon">⚠️</span><p>' + escapeHtml(feedError) + '</p><button class="rf-empty-btn" onclick="window.__mineradioFeedReload()">重试</button></div>';
  }

  function render() {
    if (feedData.length) {
      buildDOM();
    } else {
      renderEmpty();
    }
  }

  // ──────────── 滚动指示器 ────────────
  function updateIndicator() {
    if (!scroller) return;
    var indicator = document.getElementById('rf-indicator');
    if (!indicator) return;
    var maxScroll = scroller.scrollWidth - scroller.clientWidth;
    if (maxScroll <= 0) { indicator.innerHTML = ''; return; }
    var pageCount = Math.ceil(feedData.length / 3);
    var current = Math.round((scroller.scrollLeft / maxScroll) * (pageCount - 1));
    var dots = '';
    for (var i = 0; i < pageCount; i++) dots += '<span class="rf-dot' + (i === current ? ' active' : '') + '"></span>';
    indicator.innerHTML = dots;
  }

  // ──────────── 事件 ────────────
  function bindEvents() {
    if (!scroller) return;

    scroller.addEventListener('scroll', function () {
      updateIndicator();
      state.scrollPos = scroller.scrollLeft;
    }, { passive: true });

    scroller.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        scroller.scrollLeft += e.deltaY * 1.5;
      }
    }, { passive: false });

    scroller.addEventListener('click', function (e) {
      var card = e.target.closest('.rf-card');
      if (!card) return;
      var idx = parseInt(card.getAttribute('data-index'), 10);
      if (idx >= 0 && idx < feedData.length) {
        playSong(feedData[idx]);
      }
    });
  }

  function playSong(song) {
    if (!song || !song.id) return;
    if (typeof window.playFeedSong === 'function') {
      window.playFeedSong(song);
    }
  }

  // ──────────── 初始化 ────────────
  function init() {
    root = document.getElementById('recommend-feed-root');
    if (!root) return;
    loadFeed(false);
  }

  // ──────────── 公开 API ────────────
  window.__mineradioFeedReload = function () {
    feedLoaded = false;
    feedError = null;
    loadFeed(true);
  };

  window.__mineradioFeedRefresh = function (songs) {
    if (songs && songs.length) {
      feedData = songs;
      feedLoaded = true;
      feedError = null;
      window.__feedData = songs;
      cacheSet(songs);
      render();
    }
  };

  // ──────────── 自动启动 ────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
