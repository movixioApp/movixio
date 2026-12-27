// Which drawing of Lampa becomes which of ours. Made for the version pinned in Modules/LampaWeb/ModInit.cs (tree).
// A new version of Lampa: run apply.mjs, it prints the drawings it does not know.

/** <symbol id="sprite-…"> of Lampa's sprite */
export const SYMBOLS = {
  'sprite-home': 'home',
  'sprite-feed': 'feed',
  'sprite-movie': 'movie',
  'sprite-tv': 'tv',
  'sprite-catalog': 'catalog',
  'sprite-filter': 'filter',
  'sprite-hd': 'hd',
  'sprite-anime': 'anime',
  'sprite-favorite': 'favorite',
  'sprite-folder': 'folder',
  'sprite-history': 'history',
  'sprite-subscribes': 'subscribes',
  'sprite-calendar': 'calendar',
  'sprite-minipc': 'minipc',
  'sprite-settings': 'settings',
  'sprite-info': 'info',
  'sprite-console': 'console',
  'sprite-edit': 'edit',
  'sprite-person': 'user',
  'sprite-friends': 'friends',
  'sprite-fullscreen': 'fullscreen',
  'sprite-menu': 'menu',
  'sprite-search': 'search',
  'sprite-broadcast': 'cast',
  'sprite-bell': 'bell',
  'sprite-play': 'playRing',
  'sprite-dots': 'dots',
  'sprite-reaction': 'smile',
  'sprite-book': 'bookmark',
  'sprite-comment': 'comment',
  'sprite-torrent': 'torrent',
  'sprite-trailer': 'trailer',
  'sprite-backward': 'back',
  'sprite-star': 'star',
  'sprite-viewed': 'viewed',
  'sprite-top': 'trophy',
  'sprite-lock': 'lock',
  'sprite-like': 'like',
  'sprite-fire': 'fire',
  'sprite-collection': 'collection',
  'sprite-cartoon': 'cartoon',
  'sprite-plus': 'add',
  'sprite-youtube': 'trailer',
  'sprite-adult': 'adult',
  'sprite-meta-violence': 'swords',
  'sprite-meta-fear': 'ghost',
  'sprite-meta-profanity': 'profanity',
  'sprite-meta-sadness': 'sad',
  'sprite-meta-sex': 'gender',
  'sprite-meta-importance': 'alert',
  'sprite-meta-tension': 'bolt',
  'sprite-meta-pace': 'gauge',
  'sprite-meta-action': 'fire',
  'sprite-meta-romance': 'heart',
  'sprite-meta-humor': 'laugh',
  'sprite-player-prev': 'prevTrack',
  'sprite-player-next': 'nextTrack',
  'sprite-player-play': 'play',
  'sprite-player-pause': 'pause',
  'sprite-player-playlist': 'playlist',
  'sprite-player-volume': 'volume',
  'sprite-player-settings': 'filter',
  'sprite-player-subtitles': 'subs',
  'sprite-player-voice': 'mic',
  'sprite-player-pip': 'pip',
  'sprite-player-fullscreen': 'fullscreen',
  'sprite-player-flow': 'wave',
  'sprite-player-ai': 'sparks',
  'sprite-ai-agent': 'spark',
  'sprite-copy': 'copy',
  'sprite-player-info': 'info',
  'sprite-achievements': 'trophy',
  'sprite-achievements-hero': 'trophy'
};

/** Drawings inside the code: sha1 of the drawing without its spaces -> ours, null = not an icon (a live chart, the
    sprite itself). The comment is where Lampa shows it. */
export const DRAWINGS = {
  '7e08f6e104': 'user', // settings-folder__icon
  '4bedef28d5': 'layout', // settings-folder__icon
  '71139d1196': 'movie', // settings-folder__icon
  '274b603515': 'plugin', // settings-folder__icon
  '479af068b4': 'shield', // settings-folder__icon
  '117735ab9d': 'bookmark', // full-start__button selector button--book
  'dec5d3ed63': 'bell', // full-start__button selector button--subscrib
  'c4fcbbe44b': 'up', // player-panel-iptv__arrow-up
  '182762393a': 'down', // player-panel-iptv__arrow-down
  '7a1ecdfd51': 'pause', // player-video__paused hide
  'e60cefcfbf': 'star', // info__vote
  'c954d28ba4': 'doc', // full-start__button selector button--info
  'caed6aa212': 'bell', // full-start__button selector button--subscrib
  '4a0871804f': 'skeletonText', // html$1q
  'b39ab330b0': 'skeletonCard', // html$1p
  'ab0b4d8aea': 'bellNew', // html$1h
  '3767215165': 'sceneUser', // html$1f
  'a7ba29d77b': 'sceneSubscribes', // html$1e
  '1e4da6a3de': 'sceneBookmark', // html$1d
  '36e46f5d97': 'sceneHistory', // html$1c
  'dd26c843a9': 'sceneTorrent', // html$1b
  '153d790ea8': 'avatar', // html$1a
  'c24a3351f8': 'back', // html$19
  'ecaf2013fb': 'lock', // extensions__item-proto hide
  'bdda28efa9': 'download', // extensions__item-installs hide
  '0578929785': 'user', // account-modal__icon
  'dc1a64fc4a': 'sceneLogin', // account-modal__icon-svg
  '31117a960f': 'sceneStar', // cub-premium__icon selector
  'bc491cbd4d': 'catalog', // simple-button selector filter--back
  '8b067873fd': 'shieldOff', // https__icon
  'e1fcc0320c': 'feed', // feed-item__icon
  '71fac66af5': null, // speedtest__body
  'c06028a0c1': null, // ze20text        svg
  '88025796b3': 'pause', // player-video__paused hide
  'c09df2a95c': 'search', // ai-search-animation__loupe
  '378b4b3146': 'remote', // remote-helper__remote
  '930d0f1827': null, // html$t
  '3d2e9b64d1': 'up', // menu-edit-list__move move-up selector
  'eff72b0c07': 'down', // menu-edit-list__move move-down selector
  '6e9fe954a5': 'toggle', // menu-edit-list__toggle toggle selector
  '8f917e9420': 'download', // media-loading__peers
  'e7745e57b7': 'bell', // icon
  '90b6e8a676': 'rows', // icon
  'ae4a48b786': 'next', // selectbox-friends-requests__arrow
  '8613d70669': 'pinPad', // pincode-remote__circle
  '4c2328d1cb': 'backRing', // pincode-remote__remove-icon
  '9c60b9a109': 'backspace', // remove selector
  '5bde1db2a6': 'categories', // __left new_itemappend
  '320069bd17': null, // length - 1split0    return
  '23820aa1e6': 'list', // all
  '05383a13b4': 'alert', // error
  '8093f399b6': 'warning', // warning
  '70aeec7d27': 'console', // name
  '59995a4d37': 'mic', // selector simple-keyboard-mic
  '5a3937e497': 'bulb', // helper__ico
  '99e3ab2c3d': 'home', // settings-folder__icon
  'f8d5afe6c1': 'backup', // icon$1
  '05e2450fe7': 'tv', // settings-folder__icon
  '25892657f5': 'code', // icon
  '87d8f6cb37': 'docDown', // icon
  '3cf99c263f': 'mic', // keyboard: voice
  'b909abfa70': 'backspace', // keyboard: erase
  '721701d234': 'search', // keyboard: find
  'e95a498131': 'list', // search: all the recent requests
  '0f79694f54': 'enter', // keyboard: done
  'c5e9e76061': 'shift', // keyboard
  'd5b4f063ca': 'check', // a level of an achievement
};
