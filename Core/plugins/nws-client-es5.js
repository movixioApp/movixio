(function(global) {
  'use strict';

  // All tabs of a site connect with one id (it is kept in Lampa.Storage, which they share), and the server keeps
  // one connection per id: a newer one drops the older. Two open tabs took the connection from each other for as
  // long as both were open, each reconnecting 2 s after it lost it. Now the tab that connects tells the other tabs
  // (a storage event) and they let go until they need it again: when shown or focused, or asked to reconnect.
  // In one page the newest client of an id replaces the older ones for good.
  var tabId = Math.random().toString(36).slice(2) + new Date().getTime().toString(36);
  var claimKey = 'lampac_nws_claim';
  var pageClients = [];

  function claim(client) {
    if (!client.nwsId)
      return;
    for (var i = pageClients.length - 1; i >= 0; i--) {
      if (pageClients[i] !== client && pageClients[i].nwsId === client.nwsId)
        pageClients[i].close();
    }
    client._claimedAt = new Date().getTime();
    try {
      global.localStorage.setItem(claimKey, client.nwsId + '|' + tabId + '|' + client._claimedAt);
    } catch (e) {}
  }

  function inFront() {
    var doc = global.document;
    if (!doc || doc.hidden)
      return false;
    try {
      return typeof doc.hasFocus !== 'function' || doc.hasFocus();
    } catch (e) {
      return true;
    }
  }

  function resumeInFront() {
    if (!inFront())
      return;
    for (var i = 0; i < pageClients.length; i++)
      pageClients[i]._resume();
  }

  if (global.addEventListener) {
    global.addEventListener('storage', function(e) {
      if (e.key !== claimKey || !e.newValue)
        return;
      var parts = String(e.newValue).split('|');
      if (parts[1] === tabId)
        return;
      for (var i = 0; i < pageClients.length; i++) {
        // a claim older than this client's own came late: this one connected after it and keeps the id
        if (pageClients[i].nwsId === parts[0] && !(+parts[2] < pageClients[i]._claimedAt))
          pageClients[i]._yield();
      }
    });
    global.addEventListener('focus', resumeInFront);
    if (global.document && global.document.addEventListener)
      global.document.addEventListener('visibilitychange', resumeInFront);
    // the tab in front lost the connection to a tab opened in the background
    setInterval(resumeInFront, 30000);
  }

  function NativeWsClient(url, options) {

    this.options = options || {};
    this.wsVersion = this.options.wsVersion;
    if (typeof this.wsVersion !== 'number' || this.wsVersion <= 0) {
      this.wsVersion = 1;
    }

    if (typeof Lampa !== 'undefined' && Lampa) {
      var nws_id = Lampa.Storage.get('lampac_nws_id', '');
      if (!nws_id) {
        nws_id = Lampa.Utils.uid(32).toLowerCase();
        Lampa.Storage.set('lampac_nws_id', nws_id);
      }
      this.url = Lampa.Utils.addUrlComponent(url, 'id=' + nws_id);
      this.url = Lampa.Utils.addUrlComponent(this.url, 'ver=' + this.wsVersion);
    } else {
      this.url = url;
    }

    this.socket = null;
    this.connectionId = null;
    this.handlers = {};
    this.queue = [];
    this.reconnectDelay = this.options.reconnectDelay;
    if (typeof this.reconnectDelay !== 'number' || this.reconnectDelay <= 0) {
      this.reconnectDelay = 2000;
    }
    this._shouldReconnect = !!this.options.autoReconnect;
    this._reconnectTimer = null;
    this._manualReconnect = false;
    this._pingTimer = null;
    this._blockedByVersion = false;
    this._yielded = false;
    this._claimedAt = 0;
    var idMatch = /[?&]id=([^&#]+)/.exec(this.url || '');
    this.nwsId = idMatch ? idMatch[1] : '';
    pageClients.push(this);
  }

  NativeWsClient.prototype.connect = function() {
    var self = this;

    if (self._blockedByVersion) {
      return;
    }

    if (self.socket && (self.socket.readyState === WebSocket.OPEN || self.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    self._yielded = false;
    claim(self);

    var ws;
    try {
      ws = self.socket = new WebSocket(self.url);
    } catch (err) {
      self._scheduleReconnect();
      return;
    }

    self.socket.onopen = function() {
      self._clearReconnect();
      self._startPing();
      self._flushQueue();
      self._emit('Open', []);
      if (typeof self.options.onOpen === 'function') {
        self.options.onOpen();
      }
    };

    self.socket.onmessage = function(event) {
      self._handleMessage(event);
    };

    self.socket.onclose = function(event) {
      if (self._manualReconnect) {
        self._manualReconnect = false;
        return;
      }
      if (self.socket !== ws) {
        return; // one this client has already replaced: the current one keeps its id and ping
      }
      self._stopPing();
      self.connectionId = null;
      self._checkVersionBlock(event);
      if (typeof self.options.onClose === 'function') {
        self.options.onClose(event);
      }
      if (self._shouldReconnect && !self._yielded) {
        self._scheduleReconnect();
      }
    };

    self.socket.onerror = function(event) {
      if (typeof self.options.onError === 'function') {
        self.options.onError(event);
      }
    };
  };

  NativeWsClient.prototype._handleMessage = function (event) {
    if (typeof event.data === 'string' && event.data === 'pong') {
      this._emit('Pong', []);
      return;
    }

    var message;
    try {
      message = JSON.parse(event.data);
    } catch (err) {
      return;
    }

    if (!message || typeof message.method !== 'string') {
      return;
    }

    var method = message.method;
    var args = message.args || [];

    if (method === 'Connected' && args.length > 0) {
      this.connectionId = args[0];
    }

    this._emit(method, args);
  };

  NativeWsClient.prototype._emit = function(method, args) {
    var callbacks = this.handlers[method];
    if (!callbacks || !callbacks.length) {
      return;
    }

    for (var i = 0; i < callbacks.length; i++) {
      try {
        callbacks[i].apply(null, args);
      } catch (err) {
        if (typeof console !== 'undefined' && typeof console.error === 'function') {
          console.error('nws handler error:', err);
        }
      }
    }
  };

  NativeWsClient.prototype.invoke = function(method) {
    if (!method) {
      return;
    }

    var args = Array.prototype.slice.call(arguments, 1);
    var payload = JSON.stringify({
      method: method,
      args: args
    });

    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.queue.push(payload);
      return;
    }

    this.socket.send(payload);
  };

  NativeWsClient.prototype.on = function(method, handler) {
    if (!this.handlers[method]) {
      this.handlers[method] = [];
    }
    this.handlers[method].push(handler);
  };

  NativeWsClient.prototype.off = function(method, handler) {
    var callbacks = this.handlers[method];
    if (!callbacks) {
      return;
    }

    var index = callbacks.indexOf(handler);
    if (index !== -1) {
      callbacks.splice(index, 1);
    }
  };

  NativeWsClient.prototype.close = function() {
    this._shouldReconnect = false;
    this._yielded = false;
    var index = pageClients.indexOf(this);
    if (index !== -1) {
      pageClients.splice(index, 1);
    }
    this._clearReconnect();
    this._stopPing();
    if (this.socket) {
      this.socket.close();
    }
  };

  // another tab connected with this id: the server drops this connection, so let it go without reconnecting
  NativeWsClient.prototype._yield = function() {
    var live = this._reconnectTimer || (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING));
    if (!live || this._blockedByVersion) {
      return;
    }
    this._yielded = true;
    this._clearReconnect();
    this._stopPing();
    this.connectionId = null;
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      try {
        this.socket.close();
      } catch (e) {}
    }
  };

  NativeWsClient.prototype._resume = function() {
    if (this._yielded) {
      this.connect();
    }
  };

  NativeWsClient.prototype.reconnect = function(done) {
    var self = this;
    var handled = false;

    if (self._blockedByVersion)
          return;

    function onConnected() {
      if (handled) return;
      handled = true;
      self.off('RchRegistry', onConnected);
      if (typeof done === 'function') done();
    }

    self.on('RchRegistry', onConnected);
    self._clearReconnect();
    self._stopPing();
    self.connectionId = null;

    if (self.socket && (self.socket.readyState === WebSocket.OPEN || self.socket.readyState === WebSocket.CONNECTING)) {
      try {
        self._manualReconnect = true;
        self.socket.close();
      } catch (e) {}
    }

    setTimeout(function() {
      self.connect();
    }, 0);
  };

  NativeWsClient.prototype._flushQueue = function() {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    while (this.queue.length > 0) {
      var payload = this.queue.shift();
      this.socket.send(payload);
    }
  };

  NativeWsClient.prototype._scheduleReconnect = function() {
    var self = this;
    if (self._blockedByVersion || !self._shouldReconnect || self._reconnectTimer) {
      return;
    }

    self._reconnectTimer = setTimeout(function() {
      self._reconnectTimer = null;
      self.connect();
    }, self.reconnectDelay);
  };

  NativeWsClient.prototype._checkVersionBlock = function(event) {
    var reason = event && typeof event.reason === 'string' ? event.reason : '';
    if (reason.indexOf('ws_version_too_low:') !== 0) {
      return;
    }

    this._blockedByVersion = true;
    this._shouldReconnect = false;
    this._clearReconnect();
  };

  NativeWsClient.prototype._clearReconnect = function() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
  };

  NativeWsClient.prototype._startPing = function() {
    var self = this;
    if (self._pingTimer) return;
    self._pingTimer = setInterval(function() {
      if (self.socket && self.socket.readyState === WebSocket.OPEN) {
        try {
          self.socket.send("ping");
        } catch (e) {}
      }
    }, 50000);
  };

  NativeWsClient.prototype._stopPing = function() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  };

  global.NativeWsClient = NativeWsClient;
})(this);

/*
Example usage (ES5):

var client = new NativeWsClient('ws://localhost:9118/nws', {
    autoReconnect: true,
    reconnectDelay: 2000
});

client.on('Connected', function (connectionId) {
    console.log('Connected with id:', connectionId);
    client.invoke('RegistryWebLog', 'my_token');
});

client.on('Receive', function (message, plugin) {
    console.log('Log from', plugin, message);
});

client.on('event', function (uid, name, data) {
    console.log('Event', uid, name, data);
});

client.connect();
*/
