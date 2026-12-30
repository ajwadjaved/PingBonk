// Opens the camera and feeds it to the tracker.
export class Camera {
  constructor(onFace, onState) {
    this.onFace = onFace; this.onState = onState;
    this.fps = 0; this.ms = 0; this.wait = 0; this.on = false; this.label = '';
    this.last = 0;
  }

  async start() {
    if (this.on) return;
    const want = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } };
    let stream = await navigator.mediaDevices.getUserMedia({ video: want, audio: false });
    // A phone used as a camera adds a wireless hop, so prefer the one built into the Mac.
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    const built = cams.find(d => /facetime|built-?in|macbook/i.test(d.label) && !/desk view/i.test(d.label));
    const now = stream.getVideoTracks()[0];
    if (built && built.deviceId !== now.getSettings().deviceId) {
      try {
        const better = await navigator.mediaDevices.getUserMedia({ video: { ...want, deviceId: { exact: built.deviceId } } });
        now.stop(); stream = better;
      } catch { /* keep the first one */ }
    }
    this.track = stream.getVideoTracks()[0];
    this.label = this.track.label;
    this.track.onended = () => { this.stop(); this.onState({ type: 'lost' }); };
    const { readable } = new MediaStreamTrackProcessor({ track: this.track, maxBufferSize: 1 });
    if (!this.worker) {
      this.worker = new Worker('js/track-worker.js');
      this.worker.onmessage = e => this.got(e.data);
      this.worker.onerror = e => this.onState({ type: 'fail', message: e.message });
    }
    this.on = true;
    this.onState({ type: 'loading' });      // allowed; the face tracker still has to load
    this.worker.postMessage({ type: 'start', readable }, [readable]);
  }

  stop() {
    if (!this.on) return;
    this.on = false;
    this.worker?.postMessage({ type: 'stop' });
    this.track?.stop();
  }

  got(m) {
    if (m.type !== 'face') { this.onState(m); return; }
    if (!this.on) return;
    const now = performance.timeOrigin + performance.now();
    if (this.last) {
      const gap = m.arrived - this.last;
      if (gap > 0 && gap < 500) this.fps += ((1000 / gap) - this.fps) * (this.fps ? 0.05 : 1);
    }
    this.last = m.arrived;
    // Time from the picture being taken to it reaching us, when the system says.
    const held = m.cap ? m.arrived - m.cap : -1;
    m.known = held >= 0 && held < 200;
    m.held = m.known ? held : 30;
    this.wait += ((m.held) - this.wait) * 0.1;
    this.ms += (now - m.arrived - this.ms) * 0.1;
    m.taken = m.arrived - m.held - performance.timeOrigin;   // on this page's own clock
    this.onFace(m);
  }
}
