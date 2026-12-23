export interface Peer { id: string; name: string }

export type Msg =
  | { t: 'invite'; world: number }
  | { t: 'accept' }
  | { t: 'no' }
  | { t: 'ready' }
  | { t: 'rtc'; sdp: RTCSessionDescriptionInit }
  | { t: 'hit'; n: number; head: boolean }
  | { t: 'state'; hp: number; down: boolean; kills: number; deaths: number }
  | { t: 'loc'; lat: number; lng: number; acc: number }
  | { t: 'bye' };

const url = () => new URL(`${import.meta.env.BASE_URL}relay`, document.baseURI).href;

/** Finds players on the same Wi-Fi and links two phones directly, falling back to the relay if that is blocked. */
export class Net {
  readonly id = Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('');
  peers: Peer[] = [];
  /** Address another phone on this network can open. */
  address = location.href.split('#')[0];
  online: boolean | null = null;
  direct = false;
  onChange: () => void = () => {};
  onMsg: (from: Peer, m: Msg) => void = () => {};
  private es?: EventSource;
  private pc?: RTCPeerConnection;
  private dc?: RTCDataChannel;
  private mate = '';

  open(name: string) {
    this.close();
    const es = (this.es = new EventSource(`${url()}?id=${this.id}&name=${encodeURIComponent(name)}`));
    es.addEventListener('hello', (e) => {
      this.online = true;
      const { lan } = JSON.parse(e.data) as { lan: string[] };
      if (/^(localhost|127\.)/.test(location.hostname) && lan[0]) this.address = location.href.split('#')[0].replace(location.hostname, lan[0]);
      this.onChange();
    });
    es.addEventListener('peers', (e) => { this.peers = JSON.parse(e.data) as Peer[]; this.onChange(); });
    es.addEventListener('msg', (e) => {
      const { from, name: who, data } = JSON.parse(e.data) as { from: string; name: string; data: Msg };
      this.receive({ id: from, name: who }, data);
    });
    es.onerror = () => { if (this.online === null || es.readyState === 2) { this.online = false; this.onChange(); } };
  }

  close() {
    this.unlink();
    this.es?.close();
    this.es = undefined;
    this.peers = [];
    this.online = null;
  }

  unlink() {
    this.dc?.close();
    this.pc?.close();
    this.dc = this.pc = undefined;
    this.direct = false;
    this.mate = '';
  }

  private receive(from: Peer, m: Msg) {
    if (m.t === 'rtc') void this.answer(from.id, m.sdp).catch((e) => console.warn('Direct link failed, using the relay', e));
    else this.onMsg(from, m);
  }

  send(to: string, m: Msg) {
    if (this.direct && to === this.mate && this.dc?.readyState === 'open') { this.dc.send(JSON.stringify(m)); return; }
    void fetch(url(), { method: 'POST', body: JSON.stringify({ from: this.id, to, data: m }), keepalive: true }).catch(() => {});
  }

  private make(to: Peer) {
    this.unlink();
    this.mate = to.id;
    // No outside servers: both phones are on the same network.
    const pc = (this.pc = new RTCPeerConnection({ iceServers: [] }));
    const use = (dc: RTCDataChannel) => {
      this.dc = dc;
      dc.onopen = () => { this.direct = true; };
      dc.onclose = () => { this.direct = false; };
      dc.onmessage = (e) => this.receive(to, JSON.parse(e.data as string) as Msg);
    };
    pc.ondatachannel = (e) => use(e.channel);
    return { pc, use };
  }

  private gathered(pc: RTCPeerConnection) {
    return new Promise<RTCSessionDescriptionInit>((res) => {
      const done = () => res(pc.localDescription!.toJSON() as RTCSessionDescriptionInit);
      if (pc.iceGatheringState === 'complete') return done();
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') done(); });
      setTimeout(done, 1500);
    });
  }

  /** Called by the challenger once the other side has accepted. */
  async link(to: Peer) {
    try {
      const { pc, use } = this.make(to);
      use(pc.createDataChannel('game'));
      await pc.setLocalDescription();
      this.sendRelay(to.id, { t: 'rtc', sdp: await this.gathered(pc) });
    } catch (e) { console.warn('Direct link failed, using the relay', e); }
  }

  private sendRelay(to: string, m: Msg) { const d = this.direct; this.direct = false; this.send(to, m); this.direct = d; }

  private async answer(from: string, sdp: RTCSessionDescriptionInit) {
    if (sdp.type === 'answer') { await this.pc?.setRemoteDescription(sdp); return; }
    const { pc } = this.make({ id: from, name: this.peers.find((p) => p.id === from)?.name ?? '' });
    await pc.setRemoteDescription(sdp);
    await pc.setLocalDescription();
    this.sendRelay(from, { t: 'rtc', sdp: await this.gathered(pc) });
  }
}

/** Metres and bearing (radians from north) between two GPS points. */
export function between(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = Math.PI / 180, north = (b.lat - a.lat) * 111320, east = (b.lng - a.lng) * 111320 * Math.cos(a.lat * R);
  return { metres: Math.hypot(north, east), bearing: Math.atan2(east, north) };
}
