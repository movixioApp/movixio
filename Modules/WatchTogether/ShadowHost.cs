using Shared;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace WatchTogether
{
    /// <summary>
    /// Server-side state of a room the server eavesdrops on. The server never
    /// creates rooms: a room exists because a client opened its channel and a
    /// host announced a stream. Until the host vanishes, the server is a
    /// silent member; when the host is gone, it seamlessly takes over.
    /// </summary>
    public class ShadowRoom
    {
        public readonly object Lock = new();

        public string Channel;

        // host bookkeeping
        public string HostUid;
        public string HostPid;
        public string CreatorPid;
        public long HostSeen;
        public bool Hosting;
        public bool Stalled;

        // timeline
        public string State = "paused";
        public double Position;
        public long AtServerTime;
        public double Speed = 1.0;

        // metadata
        public string RoomName;
        public string Url;
        public string Title;
        public string Poster;
        public string Source;
        public string Type;
        public int Tmdb;

        /// <summary>Room code as announced by the host in the lobby (ad frames);
        /// lets the server list and re-announce rooms it keeps alive.</summary>
        public string Code;

        // server-side hold barrier (only while Hosting)
        public HashSet<string> HoldWaiting;
        public double HoldPosition;
        public Timer HoldTimer;

        public DateTime CreatedUtc = DateTime.UtcNow;
        public DateTime LastActivityUtc = DateTime.UtcNow;

        /// <summary>Display name of the member that announced the room.</summary>
        public string OwnerName;

        // ---- managed rooms (Movixio: their state frames carry m). The server holds the rights.

        public bool Managed;
        /// <summary>"one": only the controller plays, pauses, seeks and switches episodes; "all": anyone may.</summary>
        public string Mode = "one";
        /// <summary>In the public room list.</summary>
        public bool Public;
        /// <summary>Who drives the room. The creator hands it over and takes it back.</summary>
        public string ControllerPid;
        /// <summary>When the controller's connection dropped (0: it is here); the server keeps the room going meanwhile.</summary>
        public long ControllerGoneAt;
        public string Backdrop;
        public string Logo;
        public double Duration;
        /// <summary>pid -> hash of its key, first come first served: rights go to a pid only with its key.</summary>
        public readonly Dictionary<string, string> Keys = new(StringComparer.Ordinal);
        /// <summary>pid -> display name.</summary>
        public readonly Dictionary<string, string> Names = new(StringComparer.Ordinal);
    }

    /// <summary>A room advertisement overheard in the lobby channel.</summary>
    public class LobbyAd
    {
        public string SenderUid;
        public long Seen;
        public string Id;
        public string Name;
        public string Title;
        public string Poster;
        public string Owner;
        public int Members;
        public int Tmdb;
        public string Type;
        public bool Pwd;
    }

    /// <summary>
    /// The shadow host: the WatchTogether module acting as a state-keeping
    /// lparty client. While a real host is alive it silently listens and keeps
    /// a snapshot of the room (url, metadata, timeline). The moment the host's
    /// connection drops, the server steps in as the host on the wire - the
    /// members see one "host changed" toast and playback continues without a
    /// gap. When the original creator returns, the role is handed back.
    /// </summary>
    public static class ShadowHost
    {
        public const string ServerUid = "lampac";

        const string LobbyChannel = "lparty-lobby-v1";
        const string RoomPrefix = "lparty-r-";
        const int MetronomeMs = 2000;
        const int GcEveryMs = 60000;
        const double MaxAdvancableSeconds = 3600;
        const int HoldMaxMs = 15000;
        const long ReconnectGraceMs = 60000;
        const int AdTtlMs = 120000;
        /// <summary>A controller whose connection dropped keeps the room this long: weak networks come back.</summary>
        const long ControllerGraceMs = 45000;

        static Timer metronomeTimer;
        static Timer gcTimer;
        static int initialized;

        static readonly ConcurrentDictionary<string, ShadowRoom> rooms = new();

        /// <summary>Room advertisements overheard in the lobby channel: the
        /// host announces its code publicly, so the server can keep listing
        /// rooms (including ones it keeps alive) without knowing passwords.</summary>
        static readonly ConcurrentDictionary<string, LobbyAd> lobbyAds = new();

        /// <summary>pid -> last hello, per channel; used to skip the join hold
        /// for members that are reconnecting rather than new.</summary>
        static readonly ConcurrentDictionary<string, ConcurrentDictionary<string, long>> knownPids = new();

        /// <summary>The wire channel name for a room code. With an empty
        /// password this is computable server-side, which lets the server link
        /// a lobby advertisement to the room it belongs to.</summary>
        static string RoomChannelHash(string roomId, string password)
        {
            if (string.IsNullOrEmpty(roomId)) return null;
            string input = roomId.ToUpperInvariant() + "|" + (password ?? string.Empty);
            using var sha = SHA256.Create();
            byte[] hashBytes = sha.ComputeHash(Encoding.UTF8.GetBytes(input));
            return RoomPrefix + Convert.ToHexString(hashBytes).ToLowerInvariant()[..24];
        }

        // ---------------------------------------------------------------- lifecycle

        public static void Start()
        {
            if (Interlocked.Exchange(ref initialized, 1) == 1) return;
            metronomeTimer = new Timer(Metronome, null, MetronomeMs, MetronomeMs);
            gcTimer = new Timer(Gc, null, GcEveryMs, GcEveryMs);
        }

        public static void Stop()
        {
            if (Interlocked.Exchange(ref initialized, 0) == 0) return;
            metronomeTimer?.Dispose();
            gcTimer?.Dispose();
            metronomeTimer = gcTimer = null;
            rooms.Clear();
            knownPids.Clear();
        }

        // ---------------------------------------------------------------- relay hooks

        /// <summary>Whether the server's virtual member must exist in this
        /// channel right now (it is the acting host).</summary>
        public static bool ShouldHostChannel(string channelName)
        {
            if (channelName == LobbyChannel) return false;
            return rooms.TryGetValue(channelName, out var room) && room.Hosting;
        }

        public static void OnMemberJoined(string channelName, RelayChannel channel, RelayMember member)
        {
            if (channelName == LobbyChannel) return;
            if (!rooms.TryGetValue(channelName, out var room)) return;

            room.LastActivityUtc = DateTime.UtcNow;

            RelayServer.EnsureServerMember(channel);

            // Server-hosted room: answer the joiner like a host would.
            if (room.Hosting)
            {
                var pids = knownPids.GetOrAdd(channelName, _ => new ConcurrentDictionary<string, long>());
                AnswerHelloAsHost(room, channel, member, pids, 0, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            }
        }

        // ---------------------------------------------------------------- rights (managed rooms)

        /// <summary>Runs before a member's frame is broadcast. The rights frames (auth, give, take, mode) are the
        /// server's alone and never go out. In a managed room what a member may not do is dropped, and its sender
        /// gets the rights back so it can put itself right. False: the frame is not broadcast.</summary>
        public static bool Filter(string channelName, RelayChannel channel, RelayMember member, JsonElement msg, long now)
        {
            if (channelName == LobbyChannel) return true;

            string t = GetString(msg, "t");
            switch (t)
            {
                case "auth":
                    HandleAuth(channelName, channel, member, msg, now);
                    return false;
                case "give":
                case "take":
                case "mode":
                    HandleRights(channelName, channel, member, msg, t, now);
                    return false;
                // the rights are the server's word: nobody else speaks it
                case "ctl":
                    return false;
            }

            if (!rooms.TryGetValue(channelName, out var room)) return true;

            bool managed, controller, all;
            lock (room.Lock)
            {
                managed = room.Managed;
                controller = member.AuthPid != null && string.Equals(member.AuthPid, room.ControllerPid, StringComparison.Ordinal);
                all = room.Mode == "all";
            }
            if (!managed) return true;

            switch (t)
            {
                // the room's clock, its address for joiners and who hosts it: the controller's alone
                case "state":
                case "sync":
                case "hold":
                case "go":
                case "host":
                    if (controller) return true;
                    break;
                // play, pause, seek, another episode: the controller's, or anyone's when everyone drives
                case "act":
                case "url":
                    if (controller || all) return true;
                    break;
                default:
                    return true;
            }

            SendCtl(room, channel, member, now, "denied");
            return false;
        }

        /// <summary>A member proves its pid with a key it keeps: the first key a pid shows in a room is the one
        /// that pid needs from then on. Only proven pids get rights.</summary>
        static void HandleAuth(string channelName, RelayChannel channel, RelayMember member, JsonElement msg, long now)
        {
            string pid = GetString(msg, "u");
            string key = GetString(msg, "ak");
            if (string.IsNullOrEmpty(pid) || pid.Length > 64 || string.IsNullOrEmpty(key) || key.Length < 12 || key.Length > 128)
                return;

            var room = rooms.GetOrAdd(channelName, _ => new ShadowRoom { Channel = channelName });
            room.LastActivityUtc = DateTime.UtcNow;

            string hash = Sha256Hex(pid + "|" + key);
            string name = Clip(GetString(msg, "n"), 40);
            bool ok, managed, back;
            lock (room.Lock)
            {
                ok = !room.Keys.TryGetValue(pid, out var known) || string.Equals(known, hash, StringComparison.Ordinal);
                if (ok)
                {
                    room.Keys[pid] = hash;
                    if (!string.IsNullOrEmpty(name)) room.Names[pid] = name;
                }
                managed = room.Managed;
                back = ok && room.Hosting && string.Equals(pid, room.ControllerPid, StringComparison.Ordinal);
            }

            if (!ok)
            {
                SendCtl(room, channel, member, now, "auth");
                return;
            }

            member.AuthPid = pid;
            member.Pid = pid;
            if (!string.IsNullOrEmpty(name)) member.Name = name;

            if (!managed) return;

            // the controller is back: the room is its again. A page reloaded meanwhile (it is joining) plays it from
            // the room's state; then its own state sets everyone's clock.
            if (back)
            {
                SendStateFrame(room, member);
                Handback(room, channel, member, now);
            }
            BroadcastCtl(room, channel, now, back ? "back" : "join");
        }

        /// <summary>give {to}: the creator or the controller hands the room to someone present. take: the creator
        /// takes it back. mode {m, pub}: the creator lets everyone drive (or only the controller), lists the room.</summary>
        static void HandleRights(string channelName, RelayChannel channel, RelayMember member, JsonElement msg, string t, long now)
        {
            if (member.AuthPid == null || !rooms.TryGetValue(channelName, out var room)) return;

            string who = member.AuthPid;
            bool creator, controller;
            lock (room.Lock)
            {
                if (!room.Managed) return;
                creator = string.Equals(who, room.CreatorPid, StringComparison.Ordinal);
                controller = string.Equals(who, room.ControllerPid, StringComparison.Ordinal);
            }

            if (t == "mode")
            {
                if (!creator)
                {
                    SendCtl(room, channel, member, now, "denied");
                    return;
                }
                string m = GetString(msg, "m");
                lock (room.Lock)
                {
                    if (m == "one" || m == "all") room.Mode = m;
                    if (msg.TryGetProperty("pub", out var pub)) room.Public = pub.ValueKind == JsonValueKind.True || (pub.ValueKind == JsonValueKind.Number && pub.TryGetInt32(out var pv) && pv != 0);
                }
                BroadcastCtl(room, channel, now, "mode");
                return;
            }

            RelayMember target;
            if (t == "take")
                target = creator ? member : null;
            else
                target = creator || controller ? FindAuthed(channel, GetString(msg, "to"), null) : null;

            if (target == null)
            {
                SendCtl(room, channel, member, now, creator || controller ? "gone" : "denied");
                return;
            }

            SetController(room, channel, target, now, t);
        }

        /// <summary>A connected member that proved the pid (the earliest connection when there are several).</summary>
        static RelayMember FindAuthed(RelayChannel channel, string pid, string exceptUid)
        {
            if (string.IsNullOrEmpty(pid)) return null;
            lock (channel.Lock)
                return channel.Members.Values
                    .Where(m => m.Socket != null && string.Equals(m.AuthPid, pid, StringComparison.Ordinal) && !string.Equals(m.Uid, exceptUid, StringComparison.Ordinal))
                    .OrderBy(m => m.JoinedAt)
                    .FirstOrDefault();
        }

        /// <summary>The room goes to a member: it hosts from now on (its heartbeat is the room's clock).</summary>
        static void SetController(ShadowRoom room, RelayChannel channel, RelayMember target, long now, string why)
        {
            string name;
            lock (room.Lock)
            {
                room.ControllerPid = target.AuthPid;
                room.ControllerGoneAt = 0;
                room.Hosting = false;
                room.HostUid = target.Uid;
                room.HostPid = target.AuthPid;
                room.HostSeen = now;
                room.Stalled = false;
                name = NameOf(room, target.AuthPid, target);
            }

            RelayServer.Broadcast(channel, null, RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "host", u = target.AuthPid, n = name }));
            BroadcastCtl(room, channel, now, why);
        }

        /// <summary>The controller is gone for good (left, or no word within the grace): the creator gets the room,
        /// else whoever came first. Nobody: the server keeps hosting until the creator returns.</summary>
        static void FallBack(ShadowRoom room, RelayChannel channel, string leaverUid, long now)
        {
            string creatorPid;
            lock (room.Lock) creatorPid = room.CreatorPid;

            var target = FindAuthed(channel, creatorPid, leaverUid);
            if (target == null)
            {
                lock (channel.Lock)
                    target = channel.Members.Values
                        .Where(m => m.Socket != null && m.AuthPid != null && !string.Equals(m.Uid, leaverUid, StringComparison.Ordinal))
                        .OrderBy(m => m.JoinedAt)
                        .FirstOrDefault();
            }

            if (target != null) SetController(room, channel, target, now, "fallback");
        }

        static string NameOf(ShadowRoom room, string pid, RelayMember fallback = null)
        {
            if (string.IsNullOrEmpty(pid)) return string.Empty;
            if (room.Names.TryGetValue(pid, out var n)) return n;
            return fallback?.Name ?? fallback?.Alias ?? string.Empty;
        }

        /// <summary>Who drives the room, who made it, how, and who is in: what a client's controls need.</summary>
        static byte[] CtlFrame(ShadowRoom room, RelayChannel channel, long now, string why)
        {
            RelayMember[] present;
            lock (channel.Lock) present = channel.Members.Values.Where(m => m.Socket != null && m.AuthPid != null).OrderBy(m => m.JoinedAt).ToArray();

            var mem = new List<object>();
            var seen = new HashSet<string>(StringComparer.Ordinal);
            string c, cn, cr, crn, mode;
            bool pub, off;
            lock (room.Lock)
            {
                foreach (var m in present)
                    if (seen.Add(m.AuthPid)) mem.Add(new { p = m.AuthPid, n = NameOf(room, m.AuthPid, m) });
                c = room.ControllerPid ?? string.Empty;
                cn = NameOf(room, room.ControllerPid);
                cr = room.CreatorPid ?? string.Empty;
                crn = NameOf(room, room.CreatorPid);
                mode = room.Mode;
                pub = room.Public;
                off = room.ControllerGoneAt > 0;
            }

            return RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new
            {
                t = "ctl",
                u = ServerUid,
                c,
                cn,
                cr,
                crn,
                m = mode,
                pub = pub ? 1 : 0,
                off = off ? 1 : 0,
                mem,
                why,
            });
        }

        static void SendCtl(ShadowRoom room, RelayChannel channel, RelayMember target, long now, string why) =>
            _ = RelayServer.SendAsync(target, CtlFrame(room, channel, now, why));

        static void BroadcastCtl(ShadowRoom room, RelayChannel channel, long now, string why) =>
            RelayServer.Broadcast(channel, null, CtlFrame(room, channel, now, why));

        // ---------------------------------------------------------------- the room list (HTTP)

        /// <summary>Public rooms someone watches, the most watched first.</summary>
        public static List<object> PublicRooms()
        {
            long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var list = new List<(int viewers, object info)>();
            foreach (var room in rooms.Values)
            {
                bool pub;
                lock (room.Lock) pub = room.Managed && room.Public && !string.IsNullOrEmpty(room.Code);
                if (!pub) continue;
                var info = Describe(room, now, out int viewers);
                if (info != null && viewers > 0) list.Add((viewers, info));
            }
            return list.OrderByDescending(x => x.viewers).Select(x => x.info).ToList();
        }

        /// <summary>A room by its code. Everything about it for whoever can name its channel (the code with its
        /// password, or a room without one); else only that it exists and wants a password.</summary>
        public static object Lookup(string code, string ch)
        {
            long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            code = (code ?? string.Empty).Trim().ToUpperInvariant();

            if (!string.IsNullOrEmpty(ch) && rooms.TryGetValue(ch, out var byChannel))
            {
                var info = Describe(byChannel, now, out _);
                if (info != null) return info;
            }

            if (string.IsNullOrEmpty(code) || code.Length > 16) return new { found = false };

            string open = RoomChannelHash(code, string.Empty);
            if (rooms.TryGetValue(open, out var openRoom))
            {
                var info = Describe(openRoom, now, out _);
                if (info != null) return info;
            }

            foreach (var room in rooms.Values)
            {
                bool match;
                lock (room.Lock) match = string.Equals(room.Code, code, StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(room.Url);
                if (match && RelayServer.TryGetChannel(room.Channel) != null) return new { found = true, pwd = true, code };
            }

            return new { found = false };
        }

        static object Describe(ShadowRoom room, long now, out int viewers)
        {
            viewers = 0;
            var channel = RelayServer.TryGetChannel(room.Channel);
            if (channel == null) return null;
            viewers = RelayServer.HumanUids(channel).Count;

            lock (room.Lock)
            {
                if (string.IsNullOrEmpty(room.Url)) return null;

                double pos = room.Position;
                if (room.State == "playing" && room.AtServerTime > 0)
                {
                    double elapsed = (now - room.AtServerTime) / 1000.0;
                    if (elapsed > 0 && elapsed <= MaxAdvancableSeconds) pos += elapsed * room.Speed;
                }

                return new
                {
                    found = true,
                    pwd = !string.IsNullOrEmpty(room.Code) && RoomChannelHash(room.Code, string.Empty) != room.Channel,
                    code = room.Code ?? string.Empty,
                    name = room.RoomName ?? string.Empty,
                    title = room.Title ?? string.Empty,
                    poster = room.Poster ?? string.Empty,
                    backdrop = room.Backdrop ?? string.Empty,
                    logo = room.Logo ?? string.Empty,
                    type = room.Type ?? "movie",
                    tmdb = room.Tmdb,
                    viewers,
                    state = room.State,
                    position = Math.Round(pos, 1),
                    duration = Math.Round(room.Duration, 1),
                    controller = NameOf(room, room.ControllerPid),
                    creator = NameOf(room, room.CreatorPid),
                    mode = room.Managed ? room.Mode : string.Empty,
                    managed = room.Managed,
                };
            }
        }

        static string Sha256Hex(string input)
        {
            using var sha = SHA256.Create();
            return Convert.ToHexString(sha.ComputeHash(Encoding.UTF8.GetBytes(input))).ToLowerInvariant();
        }

        static string Clip(string s, int max)
        {
            if (string.IsNullOrWhiteSpace(s)) return null;
            s = s.Trim();
            return s.Length > max ? s[..max] : s;
        }

        public static void OnMemberLeft(string channelName, RelayChannel channel, RelayMember member, bool tornDown)
        {
            if (channelName == LobbyChannel)
            {
                // A lobby agent disconnected: its ads die with it.
                foreach (var key in lobbyAds.Keys.ToList())
                    if (lobbyAds.TryGetValue(key, out var ad) && string.Equals(ad.SenderUid, member.Uid, StringComparison.Ordinal))
                        lobbyAds.TryRemove(key, out var dead);
                return;
            }

            if (!rooms.TryGetValue(channelName, out var room)) return;

            long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            if (!room.Hosting && !string.IsNullOrEmpty(room.HostUid) && string.Equals(room.HostUid, member.Uid, StringComparison.Ordinal))
                BecomeHost(room, channel, now);

            if (!room.Managed || member.AuthPid == null || tornDown) return;

            // the controller's connection dropped: it keeps the rights for a while (a weak network comes back), the
            // server keeps the clock meanwhile
            bool away = false;
            lock (room.Lock)
            {
                if (string.Equals(member.AuthPid, room.ControllerPid, StringComparison.Ordinal) && room.Hosting && room.ControllerGoneAt == 0)
                {
                    room.ControllerGoneAt = now;
                    away = true;
                }
            }
            if (away && FindAuthed(channel, member.AuthPid, member.Uid) != null)
            {
                lock (room.Lock) room.ControllerGoneAt = 0;
                away = false;
            }
            BroadcastCtl(room, channel, now, away ? "away" : "leave");
        }

        public static void OnMessage(string channelName, RelayChannel channel, RelayMember member, JsonElement msg, long now)
        {
            if (channelName == LobbyChannel)
            {
                HandleLobby(member, msg, now);
                return;
            }

            var room = rooms.GetOrAdd(channelName, _ => new ShadowRoom { Channel = channelName });
            room.LastActivityUtc = DateTime.UtcNow;

            string t = GetString(msg, "t");
            string pid = GetString(msg, "u");
            string name = GetString(msg, "n");

            if (!string.IsNullOrEmpty(pid)) member.Pid = pid;
            if (!string.IsNullOrEmpty(name)) member.Name = name;

            switch (t)
            {
                case "state": ObserveState(room, channel, member, msg, now); break;
                case "sync": ObserveSync(room, member, msg, now); break;
                case "act": ObserveAct(room, msg, now); break;
                case "url": ObserveUrl(room, member, msg); break;
                case "buf": ObserveBuf(room, member, msg); break;
                case "host": HandleHostClaim(room, channel, member, msg, now); break;
                case "hello": HandleHello(room, channel, member, msg, now); break;
                case "ready": HandleReady(room, channel, member, now); break;
                case "bye": HandleBye(room, channel, member, now); break;
            }
        }

        /// <summary>The lobby is server-answered: hosts advertise their code
        /// in `ad` frames, the server caches them and re-announces rooms it
        /// keeps alive - so the list survives a host handover.</summary>
        static void HandleLobby(RelayMember member, JsonElement msg, long now)
        {
            string t = GetString(msg, "t");

            if (t == "ad")
            {
                if (msg.TryGetProperty("r", out var r) && r.ValueKind == JsonValueKind.Object)
                {
                    string id = GetString(r, "id");
                    if (!string.IsNullOrWhiteSpace(id) && id.Length <= 16)
                    {
                        lobbyAds[id] = new LobbyAd
                        {
                            SenderUid = member.Uid,
                            Seen = now,
                            Id = id,
                            Name = GetString(r, "name") ?? id,
                            Title = GetString(r, "title") ?? string.Empty,
                            Poster = GetString(r, "poster") ?? string.Empty,
                            Owner = GetString(r, "owner") ?? string.Empty,
                            Members = GetInt(r, "members"),
                            Tmdb = GetInt(r, "tmdb"),
                            Type = GetString(r, "type") ?? "movie",
                            Pwd = GetInt(r, "pwd") != 0,
                        };
                    }
                }
                return;
            }

            if (t != "who") return;

            var listed = new HashSet<string>(StringComparer.Ordinal);

            // Server-kept rooms first, with live member counts.
            foreach (var room in rooms.Values)
            {
                string code, name, title, poster, owner, type;
                int tmdb;
                bool hasUrl;
                lock (room.Lock)
                {
                    code = room.Managed && !room.Public ? null : room.Code;
                    hasUrl = !string.IsNullOrEmpty(room.Url);
                    name = room.RoomName;
                    title = room.Title;
                    poster = room.Poster;
                    owner = room.OwnerName;
                    type = room.Type;
                    tmdb = room.Tmdb;
                }

                if (string.IsNullOrWhiteSpace(code) || listed.Contains(code) || !hasUrl) continue;

                var channel = RelayServer.TryGetChannel(room.Channel);
                int members = channel == null ? 0 : RelayServer.HumanUids(channel).Count;
                SendLobbyAd(member, now, code, name, title, poster, owner, members, RoomChannelHash(code, string.Empty) != room.Channel, tmdb, type);
                listed.Add(code);
            }

            // Cached ads from hosts. Provably alive (passwordless) rooms
            // outlive the TTL; the rest go stale with their announcer.
            foreach (var ad in lobbyAds.Values.OrderByDescending(a => a.Seen))
            {
                if (listed.Contains(ad.Id)) continue;

                string hash = RoomChannelHash(ad.Id, string.Empty);
                bool tracked = hash != null && rooms.ContainsKey(hash);
                if (now - ad.Seen > AdTtlMs && !tracked) continue;

                int members = ad.Members;
                if (tracked)
                {
                    var channel = RelayServer.TryGetChannel(hash);
                    if (channel != null) members = RelayServer.HumanUids(channel).Count;
                }

                SendLobbyAd(member, now, ad.Id, ad.Name, ad.Title, ad.Poster, ad.Owner, members, true, ad.Tmdb, ad.Type);
                listed.Add(ad.Id);
            }
        }

        static void SendLobbyAd(RelayMember target, long now, string id, string name, string title, string poster, string owner, int members, bool pwd, int tmdb, string type)
        {
            var frame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new
            {
                t = "ad",
                r = new { id, name, title, poster, owner, members, pwd = pwd ? 1 : 0, tmdb, type }
            });
            _ = RelayServer.SendAsync(target, frame);
        }

        // ---------------------------------------------------------------- observation

        static void ObserveState(ShadowRoom room, RelayChannel channel, RelayMember member, JsonElement msg, long now)
        {
            // A managed room is born from the state of an authenticated member naming itself the controller: it
            // sets the rights (after a server restart the room comes back the same way).
            string mode = GetString(msg, "m");
            bool managed, born = false;
            lock (room.Lock)
            {
                if (!room.Managed && (mode == "one" || mode == "all") && member.AuthPid != null &&
                    string.Equals(GetString(msg, "c"), member.AuthPid, StringComparison.Ordinal))
                {
                    room.Managed = born = true;
                    room.Mode = mode;
                    room.Public = GetInt(msg, "pub") != 0;
                    room.ControllerPid = member.AuthPid;
                    room.CreatorPid = Clip(GetString(msg, "cr"), 64) ?? member.AuthPid;
                    room.ControllerGoneAt = 0;
                }
                managed = room.Managed;
            }

            // While hosting, only the creator may take the room back (a managed room: its controller, the only
            // one whose state gets here).
            if (room.Hosting)
            {
                if (!managed && !string.Equals(member.Pid, room.CreatorPid, StringComparison.Ordinal))
                {
                    AssertHost(room, channel, now);
                    return;
                }
                Handback(room, channel, member, now);
            }

            string url = GetString(msg, "url");
            if (string.IsNullOrWhiteSpace(url)) return;

            lock (room.Lock)
            {
                room.HostUid = member.Uid;
                if (managed)
                {
                    room.HostPid = member.AuthPid ?? member.Pid ?? member.Uid;
                    room.Backdrop = Clip(GetString(msg, "bd"), 600) ?? room.Backdrop;
                    room.Logo = Clip(GetString(msg, "lg"), 600) ?? room.Logo;
                    double du = GetDouble(msg, "du");
                    if (du > 0 && du < 2592000) room.Duration = du;
                }
                else
                {
                    room.HostPid = GetString(msg, "own") ?? member.Pid ?? member.Uid;
                    room.CreatorPid = room.HostPid;
                }
                room.HostSeen = now;
                room.Hosting = false;
                room.Stalled = false;

                room.RoomName = GetString(msg, "rn") ?? room.RoomName;
                room.Url = url.Trim();
                room.Title = GetString(msg, "ti") ?? room.Title;
                room.Poster = GetString(msg, "po") ?? room.Poster;
                room.Tmdb = GetInt(msg, "tm");
                room.Source = GetString(msg, "src") ?? room.Source;
                room.Type = GetString(msg, "ty") ?? room.Type;
                room.Code = GetString(msg, "cd") ?? room.Code;
                room.OwnerName = member.Alias ?? room.OwnerName;

                room.State = GetString(msg, "s") == "playing" ? "playing" : "paused";
                double p = GetDouble(msg, "p");
                if (!double.IsNaN(p) && !double.IsInfinity(p) && p >= 0 && p <= 2592000) room.Position = p;
                room.Speed = GetSpeedOr(msg, room.Speed);
                room.AtServerTime = now;
            }

            RelayServer.EnsureServerMember(channel);
            if (born) BroadcastCtl(room, channel, now, "new");
        }

        static void ObserveSync(ShadowRoom room, RelayMember member, JsonElement msg, long now)
        {
            string s = GetString(msg, "s") == "playing" ? "playing" : "paused";
            double p = GetDouble(msg, "p");
            double sp = GetSpeedOr(msg, room.Speed);

            lock (room.Lock)
            {
                if (room.Hosting) return;

                bool fromHost = string.Equals(room.HostUid, member.Uid, StringComparison.Ordinal) ||
                                (!string.IsNullOrEmpty(room.HostPid) && string.Equals(room.HostPid, member.Pid, StringComparison.Ordinal));

                if (!fromHost && string.IsNullOrEmpty(room.HostUid))
                {
                    // No known host yet: adopt the sender.
                    room.HostUid = member.Uid;
                    room.HostPid = member.Pid;
                    room.CreatorPid = member.Pid;
                    fromHost = true;
                }

                if (!fromHost) return;

                room.State = s;
                if (!double.IsNaN(p) && !double.IsInfinity(p) && p >= 0 && p <= 2592000) room.Position = p;
                room.Speed = sp;
                room.AtServerTime = now;
                room.HostSeen = now;
            }
        }

        static void ObserveAct(ShadowRoom room, JsonElement msg, long now)
        {
            // Acts from anyone move the room; the host's next sync re-asserts. A managed room the server hosts
            // takes the acts that got through as the host would.
            if (room.Hosting && !room.Managed) return;

            string s = GetString(msg, "s") == "playing" ? "playing" : "paused";
            double p = GetDouble(msg, "p");

            lock (room.Lock)
            {
                room.State = s;
                if (!double.IsNaN(p) && !double.IsInfinity(p) && p >= 0 && p <= 2592000) room.Position = p;
                room.Speed = GetSpeedOr(msg, room.Speed);
                room.AtServerTime = now;
            }
        }

        static void ObserveUrl(ShadowRoom room, RelayMember member, JsonElement msg)
        {
            lock (room.Lock)
            {
                bool fromHost = string.Equals(room.HostUid, member.Uid, StringComparison.Ordinal) ||
                                (!string.IsNullOrEmpty(room.HostPid) && string.Equals(room.HostPid, member.Pid, StringComparison.Ordinal));
                // a managed room's urls got through the rights already (the controller, or anyone when all drive)
                if (!room.Managed && (!fromHost || room.Hosting)) return;

                string url = GetString(msg, "url");
                if (string.IsNullOrWhiteSpace(url)) return;

                room.Url = url.Trim();
                string ti = GetString(msg, "ti");
                if (!string.IsNullOrEmpty(ti)) room.Title = ti.Trim();
                room.State = "paused";
                room.Position = 0;
                room.AtServerTime = 0;
                room.Stalled = false;
            }
        }

        static void ObserveBuf(ShadowRoom room, RelayMember member, JsonElement msg)
        {
            lock (room.Lock)
            {
                bool fromHost = string.Equals(room.HostUid, member.Uid, StringComparison.Ordinal) ||
                                (!string.IsNullOrEmpty(room.HostPid) && string.Equals(room.HostPid, member.Pid, StringComparison.Ordinal));
                if (!fromHost) return;

                room.Stalled = GetBool(msg, "v");
            }
        }

        static void HandleHostClaim(ShadowRoom room, RelayChannel channel, RelayMember member, JsonElement msg, long now)
        {
            if (room.Hosting)
            {
                // Claims are dropped; the server re-asserts itself.
                AssertHost(room, channel, now);
                return;
            }

            string claimer = GetString(msg, "u");
            if (string.IsNullOrEmpty(claimer)) return;

            lock (room.Lock)
            {
                room.HostUid = member.Uid;
                room.HostPid = claimer;
                room.CreatorPid = claimer;
                room.HostSeen = now;
                room.Hosting = false;
            }
        }

        static void HandleHello(ShadowRoom room, RelayChannel channel, RelayMember member, JsonElement msg, long now)
        {
            string pid = GetString(msg, "u") ?? member.Pid;
            string name = GetString(msg, "n");
            string cd = GetString(msg, "cd");

            var pids = knownPids.GetOrAdd(channel.Name, _ => new ConcurrentDictionary<string, long>());
            long seenBefore = 0;
            if (!string.IsNullOrEmpty(pid))
            {
                pids.TryGetValue(pid, out seenBefore);
                pids[pid] = now;
            }

            // The first participant stating the code links the room to its listing.
            if (!string.IsNullOrWhiteSpace(cd))
            {
                lock (room.Lock)
                {
                    if (string.IsNullOrEmpty(room.Code)) room.Code = cd.Trim().ToUpperInvariant();
                }
            }

            if (!room.Hosting) return;

            if (room.Managed)
            {
                // the controller came back with its auth already; anyone else: the room as it is, no hold
                if (member.AuthPid != null && string.Equals(member.AuthPid, room.ControllerPid, StringComparison.Ordinal))
                    Handback(room, channel, member, now);
                else
                    AnswerHelloAsHost(room, channel, member, pids, seenBefore, now);
                return;
            }

            if (!string.IsNullOrEmpty(pid) && string.Equals(pid, room.CreatorPid, StringComparison.Ordinal))
            {
                Handback(room, channel, member, now);
                return;
            }

            AnswerHelloAsHost(room, channel, member, pids, seenBefore, now);
        }

        /// <summary>Server-hosting room, newcomer arrived: introduce the room
        /// and, like a real host, freeze it while they buffer.</summary>
        static void AnswerHelloAsHost(ShadowRoom room, RelayChannel channel, RelayMember member, ConcurrentDictionary<string, long> pids, long seenBefore, long now)
        {
            if (!room.Hosting) return;

            RelayServer.EnsureServerMember(channel);
            SendStateFrame(room, member);

            bool reconnected = now - seenBefore < ReconnectGraceMs;

            bool playing;
            lock (room.Lock) playing = room.State == "playing" && !string.IsNullOrEmpty(room.Url);

            if (!playing) return;
            if (reconnected) return;
            // managed rooms never freeze for a joiner: it catches up on its own
            if (room.Managed) return;

            StartHold(room, channel, now);
        }

        static void HandleReady(ShadowRoom room, RelayChannel channel, RelayMember member, long now)
        {
            lock (room.Lock)
            {
                if (!room.Hosting || room.HoldWaiting == null) return;
                room.HoldWaiting.Remove(member.Uid);
                if (room.HoldWaiting.Count > 0) return;
            }
            ReleaseHold(room, channel, now);
        }

        static void HandleBye(ShadowRoom room, RelayChannel channel, RelayMember member, long now)
        {
            bool wasHost, controllerLeft;
            lock (room.Lock)
            {
                wasHost = !room.Hosting && !string.IsNullOrEmpty(room.HostUid) && string.Equals(room.HostUid, member.Uid, StringComparison.Ordinal);
                controllerLeft = room.Managed && member.AuthPid != null && string.Equals(member.AuthPid, room.ControllerPid, StringComparison.Ordinal);
            }

            // the controller left on purpose: the room goes on with the creator (or whoever came first) at once
            if (controllerLeft)
            {
                FallBack(room, channel, member.Uid, now);
                bool handed;
                lock (room.Lock) handed = !string.Equals(room.ControllerPid, member.AuthPid, StringComparison.Ordinal);
                if (handed) return;
            }

            if (wasHost) BecomeHost(room, channel, now);
        }

        // ---------------------------------------------------------------- host transitions

        static void BecomeHost(ShadowRoom room, RelayChannel channel, long now)
        {
            if (room.Hosting) return;

            lock (room.Lock)
            {
                room.Hosting = true;
                room.HostUid = ServerUid;
                room.HostSeen = now;
                room.Stalled = false;

                if (room.State == "playing" && room.AtServerTime > 0)
                {
                    // Continue exactly where the dead host was last heard.
                    double elapsed = (now - room.AtServerTime) / 1000.0;
                    if (elapsed > 0 && elapsed <= MaxAdvancableSeconds)
                        room.Position += elapsed * room.Speed;
                    room.AtServerTime = now;
                }
            }

            RelayServer.EnsureServerMember(channel);
            AssertHost(room, channel, now);

            double pos;
            string state;
            double speed;
            lock (room.Lock) { state = room.State; pos = room.Position; speed = room.Speed; }
            var sync = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "sync", u = ServerUid, s = state, p = pos, sp = speed });
            RelayServer.Broadcast(channel, null, sync);
        }

        static void Handback(ShadowRoom room, RelayChannel channel, RelayMember member, long now)
        {
            lock (room.Lock)
            {
                room.Hosting = false;
                room.HostUid = member.Uid;
                room.HostPid = member.Pid;
                room.HostSeen = now;
                room.Stalled = false;
                if (room.Managed) room.ControllerGoneAt = 0;
            }

            var frame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "host", u = member.Pid, n = member.Name ?? member.Alias ?? string.Empty });
            RelayServer.Broadcast(channel, null, frame);
        }

        static void AssertHost(ShadowRoom room, RelayChannel channel, long now)
        {
            var frame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "host", u = ServerUid, n = "Lampac" });
            RelayServer.Broadcast(channel, null, frame);
        }

        // ---------------------------------------------------------------- hold barrier (server as host)

        static void StartHold(ShadowRoom room, RelayChannel channel, long now)
        {
            lock (room.Lock)
            {
                if (room.HoldWaiting != null) return; // already holding

                AdvanceClock(room, now);
                room.HoldPosition = room.Position;

                room.HoldWaiting = new HashSet<string>(RelayServer.HumanUids(channel), StringComparer.Ordinal);
                if (room.HoldWaiting.Count == 0) return;
            }

            var holdFrame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "hold", u = ServerUid, p = room.HoldPosition, sp = room.Speed });
            RelayServer.Broadcast(channel, null, holdFrame);

            lock (room.Lock)
            {
                room.HoldTimer?.Dispose();
                room.HoldTimer = new Timer(_ =>
                {
                    var ch = RelayServer.TryGetChannel(room.Channel);
                    if (ch != null) ReleaseHold(room, ch, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
                }, null, HoldMaxMs, Timeout.Infinite);
            }
        }

        /// <summary>Freeze the clock base at the current position.</summary>
        static void AdvanceClock(ShadowRoom room, long now)
        {
            if (room.State == "playing" && room.AtServerTime > 0)
            {
                double elapsed = (now - room.AtServerTime) / 1000.0;
                if (elapsed > 0 && elapsed <= MaxAdvancableSeconds) room.Position += elapsed * room.Speed;
            }
            room.AtServerTime = now;
        }

        static void ReleaseHold(ShadowRoom room, RelayChannel channel, long now)
        {
            double position;
            lock (room.Lock)
            {
                room.HoldWaiting = null;
                room.HoldTimer?.Dispose();
                room.HoldTimer = null;
                room.State = "playing";
                room.Position = room.HoldPosition;
                room.AtServerTime = now;
                position = room.HoldPosition;
            }

            var goFrame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "go", u = ServerUid, p = position, sp = room.Speed });
            RelayServer.Broadcast(channel, null, goFrame);
        }

        // ---------------------------------------------------------------- metronome

        /// <summary>While the server hosts, nobody's player drives the clock:
        /// the metronome advances the room by wall time and beats every couple
        /// of seconds, exactly like the host heartbeats it replaces.</summary>
        static void Metronome(object _)
        {
            try
            {
                long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

                foreach (var room in rooms.Values)
                {
                    if (!room.Hosting) continue;
                    var channel = RelayServer.TryGetChannel(room.Channel);
                    if (channel == null) continue;

                    bool expired;
                    lock (room.Lock) expired = room.Managed && room.ControllerGoneAt > 0 && now - room.ControllerGoneAt > ControllerGraceMs;
                    if (expired)
                    {
                        FallBack(room, channel, null, now);
                        if (!room.Hosting) continue;
                    }

                    bool playing;
                    lock (room.Lock)
                    {
                        playing = room.State == "playing" && !room.Stalled;
                        if (playing && room.AtServerTime > 0)
                        {
                            double elapsed = (now - room.AtServerTime) / 1000.0;
                            if (elapsed > 0 && elapsed <= MaxAdvancableSeconds)
                                room.Position += elapsed * room.Speed;
                            room.AtServerTime = now;
                        }
                    }

                    if (!playing) continue;

                    double pos, speed;
                    string state;
                    lock (room.Lock) { pos = room.Position; speed = room.Speed; state = room.State; }

                    var frame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, new { t = "sync", u = ServerUid, s = state, p = pos, sp = speed });
                    RelayServer.Broadcast(channel, null, frame);
                }
            }
            catch { }
        }

        // ---------------------------------------------------------------- gc

        static void Gc(object _)
        {
            try
            {
                var emptyLimit = DateTime.UtcNow.AddMinutes(-Math.Max(5, ModInit.conf.gc_empty_timeout_minutes));
                var lifeLimit = DateTime.UtcNow.AddHours(-Math.Max(1, ModInit.conf.gc_max_lifetime_hours));

                foreach (var room in rooms.Values.ToArray())
                {
                    bool hasHumans = false;
                    var channel = RelayServer.TryGetChannel(room.Channel);
                    if (channel != null)
                    {
                        lock (channel.Lock)
                            hasHumans = channel.Members.Keys.Any(u => !string.Equals(u, ServerUid, StringComparison.Ordinal));
                    }

                    bool expired = room.CreatedUtc < lifeLimit ||
                                   (!hasHumans && room.LastActivityUtc < emptyLimit);

                    if (expired)
                    {
                        rooms.TryRemove(room.Channel, out var deadRoom);
                        knownPids.TryRemove(room.Channel, out var deadPids);
                    }
                }

                long cutoff = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - ReconnectGraceMs;
                foreach (var pids in knownPids.Values)
                {
                    foreach (var key in pids.Keys.ToList())
                    {
                        if (!pids.TryGetValue(key, out var seen) || seen < cutoff)
                            pids.TryRemove(key, out var deadPid);
                    }
                }

                long adCutoff = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - AdTtlMs;
                foreach (var key in lobbyAds.Keys.ToList())
                {
                    if (!lobbyAds.TryGetValue(key, out var ad) || ad.Seen < adCutoff)
                        lobbyAds.TryRemove(key, out var deadAd);
                }
            }
            catch { }
        }

        // ---------------------------------------------------------------- helpers

        static void SendStateFrame(ShadowRoom room, RelayMember target)
        {
            long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

            double pos;
            string state;
            double speed;
            var body = new Dictionary<string, object>();
            lock (room.Lock)
            {
                pos = room.Position;
                speed = room.Speed;
                state = room.State;
                if (state == "playing" && room.AtServerTime > 0)
                {
                    double elapsed = (now - room.AtServerTime) / 1000.0;
                    if (elapsed > 0 && elapsed <= MaxAdvancableSeconds) pos += elapsed * room.Speed;
                }

                body["t"] = "state";
                body["rn"] = room.RoomName ?? string.Empty;
                body["own"] = ServerUid;
                body["url"] = room.Url ?? string.Empty;
                body["ti"] = room.Title ?? string.Empty;
                body["po"] = room.Poster ?? string.Empty;
                body["tm"] = room.Tmdb;
                body["src"] = room.Source ?? string.Empty;
                body["ty"] = room.Type ?? "movie";
                body["s"] = state;
                body["p"] = pos;
                body["sp"] = speed;
                if (room.Managed)
                {
                    body["m"] = room.Mode;
                    body["c"] = room.ControllerPid ?? string.Empty;
                    body["cr"] = room.CreatorPid ?? string.Empty;
                    body["pub"] = room.Public ? 1 : 0;
                    body["bd"] = room.Backdrop ?? string.Empty;
                    body["lg"] = room.Logo ?? string.Empty;
                    body["du"] = room.Duration;
                    body["cd"] = room.Code ?? string.Empty;
                }
            }

            var frame = RelayServer.BuildMessageFrame(ServerUid, "Lampac", now, body);

            _ = RelayServer.SendAsync(target, frame);
        }

        static string GetString(JsonElement obj, string name)
        {
            if (obj.ValueKind != JsonValueKind.Object) return null;
            if (!obj.TryGetProperty(name, out var el)) return null;
            if (el.ValueKind == JsonValueKind.String) return el.GetString();
            if (el.ValueKind == JsonValueKind.Null) return null;
            return el.ToString();
        }

        static double GetDouble(JsonElement obj, string name)
        {
            if (obj.ValueKind != JsonValueKind.Object) return 0;
            if (obj.TryGetProperty(name, out var el) && el.ValueKind == JsonValueKind.Number && el.TryGetDouble(out var val))
                return val;
            return 0;
        }

        static double GetSpeedOr(JsonElement obj, double fallback)
        {
            double v = GetDouble(obj, "sp");
            return v >= 0.25 && v <= 4.0 ? v : fallback;
        }

        static int GetInt(JsonElement obj, string name)
        {
            if (obj.ValueKind != JsonValueKind.Object) return 0;
            if (obj.TryGetProperty(name, out var el) && el.ValueKind == JsonValueKind.Number && el.TryGetInt32(out var val))
                return val;
            return 0;
        }

        static bool GetBool(JsonElement obj, string name)
        {
            if (obj.ValueKind != JsonValueKind.Object) return false;
            return obj.TryGetProperty(name, out var el) && el.ValueKind == JsonValueKind.True;
        }
    }
}
