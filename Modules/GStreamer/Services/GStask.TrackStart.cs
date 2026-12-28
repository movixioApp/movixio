using Gst;
using System;
using System.Collections.Generic;
using System.Threading;

namespace GStreamer.Services;

public partial class GStask
{
    // The mux counts each track from its own first sample, so what that sample's time is in the file is read right at the
    // mux, once after every start and every jump. The timestamper moves video by 1000 hours together with its segment: by
    // how much is seen from the same segment in front of it. An encoder does the same.
    sealed class TrackStart
    {
        public Pad Pad;
        public ulong ProbeId;
        public Gst.PadProbeCallback Callback;
        public long SegmentStart;
        public long FileSegmentStart;   // the same moment as the file has it
        public long StartNs;
        public bool Known;
    }

    readonly List<TrackStart> trackStarts = new(3);
    long videoSourceSegmentStart = -1;   // nothing on the way moves the video
    long trackDelayNs = -1;

    void InstallTrackStartProbes()
    {
        RemoveTrackStartProbes();

        using var mux = bin?.GetByName("mux");
        using var shifter = bin?.GetByName("video_encoder") ?? bin?.GetByName("video_timestamper");

        AddTrackStartProbe(shifter?.GetStaticPad("sink"), PadProbeType.EventDownstream, (pad, info) =>
        {
            try
            {
                using var ev = info.GetEvent();

                if (TryGetTimeSegment(ev, out ulong start, out _))
                    Volatile.Write(ref videoSourceSegmentStart, (long)start);
            }
            catch { }

            return PadProbeReturn.Ok;
        });

        foreach (bool video in new[] { true, false })
        {
            var track = new TrackStart();

            AddTrackStartProbe(
                mux?.GetStaticPad(video ? "video_0" : "audio_0"),
                PadProbeType.EventDownstream | PadProbeType.EventFlush | PadProbeType.Buffer,
                (pad, info) =>
                {
                    // an exception here would end the whole process
                    try
                    {
                        return ReadTrackStart(track, video, info) ? PadProbeReturn.Ok : PadProbeReturn.Drop;
                    }
                    catch
                    {
                        return PadProbeReturn.Ok;
                    }
                },
                track
            );
        }
    }

    void AddTrackStartProbe(Pad pad, PadProbeType type, Gst.PadProbeCallback callback, TrackStart track = null)
    {
        if (pad == null)
            return;

        track ??= new TrackStart();
        track.Pad = pad;
        track.Callback = callback;
        track.ProbeId = pad.AddProbe(type, callback);
        trackStarts.Add(track);
    }

    void RemoveTrackStartProbes()
    {
        foreach (TrackStart track in trackStarts)
        {
            try
            {
                if (track.ProbeId != 0)
                    track.Pad.RemoveProbe(track.ProbeId);

                track.Pad.Dispose();
            }
            catch { }
        }

        trackStarts.Clear();
    }

    /// <summary>false - the mux must not see this buffer.</summary>
    bool ReadTrackStart(TrackStart track, bool video, PadProbeInfo info)
    {
        var reader = mp4Reader;   // the task may be thrown out while its pipeline is still starting
        if (reader == null)
            return true;

        long source = video ? Volatile.Read(ref videoSourceSegmentStart) : -1;

        if ((info.Type & (PadProbeType.EventDownstream | PadProbeType.EventFlush)) != 0)
        {
            using var ev = info.GetEvent();

            if (ev?.Type == EventType.FlushStop)
            {
                track.Known = false;
            }
            else if (TryGetTimeSegment(ev, out ulong start, out _))
            {
                track.SegmentStart = (long)start;
                long moved = (source >= 0 ? source : track.SegmentStart) - track.FileSegmentStart;
                track.FileSegmentStart += moved;

                // a block earlier than the file's first one: the demuxer moves the beginning back without a flush, and the
                // mux goes on counting from where it began
                if (track.Known && moved != 0)
                    reader.SetTrackStart(video, track.StartNs += moved);
            }

            return true;
        }

        if ((info.Type & PadProbeType.Buffer) == 0 || track.Known)
            return true;

        using var buffer = info.GetBuffer();
        if (buffer == null)
            return true;

        ulong presentationTime = buffer.Handle.GetPts();
        ulong decodeTime = buffer.Handle.GetDts();

        if (decodeTime == ulong.MaxValue)
            decodeTime = presentationTime;

        if (decodeTime == ulong.MaxValue)
            return true;

        // After a jump the sound comes from the beginning of the cluster, up to seconds before the picture. The mux throws
        // it away too, but only after it was told that both tracks have data: for every such buffer it let one picture
        // go ahead of the sound, and the first parts after the jump had next to no sound in them.
        if (presentationTime != ulong.MaxValue && (long)presentationTime < track.SegmentStart)
            return false;

        // the timestamper's own segment comes behind the frames it still holds, so the newest one in front of it counts
        track.FileSegmentStart = source >= 0 ? source : track.SegmentStart;
        track.StartNs = (long)decodeTime - track.SegmentStart + track.FileSegmentStart;
        track.Known = true;

        // a task always begins with the beginning of the file, and what it needs there serves all its jumps:
        // a part has the same times however the viewer came to it
        if (video && trackDelayNs < 0)
        {
            trackDelayNs = Math.Max(0, -track.StartNs);
            reader.SetDelay(trackDelayNs);
        }

        reader.SetTrackStart(video, track.StartNs);
        return true;
    }
}
