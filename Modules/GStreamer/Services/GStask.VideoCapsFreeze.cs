using Gst;
using System.Threading;

namespace GStreamer.Services;

public partial class GStask
{
    // Some sources (seen on 4K HEVC HDR WEB-DLs with in-band SEI / multilayer SPS) make the parser
    // renegotiate the video caps mid-stream, e.g. without mastering-display-info. A fragmented mp4mux
    // refuses caps that are not a superset of the current ones -> not-negotiated -> the task dies and
    // every segment answers 502. Once data has reached the mux its init.mp4 is fixed anyway, so after
    // the first video buffer the mux keeps the caps it has and later caps events on its video pad are
    // dropped. A mux reset to READY (pipeline reuse on seek) has no caps: the next caps pass and re-arm.
    Pad videoCapsFreezePad;
    ulong videoCapsFreezeProbeId;
    Gst.PadProbeCallback videoCapsFreezeProbeCallback;
    int videoCapsDataStarted;

    void InstallVideoCapsFreezeProbe()
    {
        RemoveVideoCapsFreezeProbe();

        try
        {
            using var mux = bin?.GetByName("mux");
            videoCapsFreezePad = mux?.GetStaticPad("video_0");

            if (videoCapsFreezePad == null)
                return;

            videoCapsFreezeProbeCallback = OnVideoCapsFreezeProbe;
            videoCapsFreezeProbeId = videoCapsFreezePad.AddProbe(
                PadProbeType.EventDownstream | PadProbeType.Buffer,
                videoCapsFreezeProbeCallback
            );

            if (videoCapsFreezeProbeId == 0)
                RemoveVideoCapsFreezeProbe();
        }
        catch
        {
            RemoveVideoCapsFreezeProbe();
        }
    }

    void RemoveVideoCapsFreezeProbe()
    {
        if (videoCapsFreezePad != null && videoCapsFreezeProbeId != 0)
        {
            try
            {
                videoCapsFreezePad.RemoveProbe(videoCapsFreezeProbeId);
            }
            catch { }
        }

        videoCapsFreezeProbeId = 0;
        videoCapsFreezeProbeCallback = null;
        Volatile.Write(ref videoCapsDataStarted, 0);

        try
        {
            videoCapsFreezePad?.Dispose();
        }
        catch { }

        videoCapsFreezePad = null;
    }

    PadProbeReturn OnVideoCapsFreezeProbe(Pad pad, PadProbeInfo info)
    {
        if ((info.Type & PadProbeType.Buffer) != 0)
        {
            Volatile.Write(ref videoCapsDataStarted, 1);
            return PadProbeReturn.Ok;
        }

        if ((info.Type & PadProbeType.EventDownstream) == 0)
            return PadProbeReturn.Ok;

        using var ev = info.GetEvent();

        if (ev?.Type != EventType.Caps)
            return PadProbeReturn.Ok;

        // first caps, or the mux was reset: it needs these caps
        if (!pad.HasCurrentCaps())
        {
            Volatile.Write(ref videoCapsDataStarted, 0);
            return PadProbeReturn.Ok;
        }

        return Volatile.Read(ref videoCapsDataStarted) != 0
            ? PadProbeReturn.Drop
            : PadProbeReturn.Ok;
    }
}
