/* Pretend dongles that store what is written and answer reads, like the real
   ones do. Used by test/dongle.test.mjs; also runs in a browser. */
class Fake {
  constructor(props) { Object.assign(this, { opened: false, listeners: new Set(), collections: [{ usagePage: 0xff00 }], sent: [] }, props); }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  addEventListener(type, fn) { if (type === 'inputreport') this.listeners.add(fn); }
  removeEventListener(type, fn) { this.listeners.delete(fn); }
  async sendReport(reportId, data) {
    const bytes = [...new Uint8Array(data.buffer ?? data)];
    this.sent.push(bytes);
    const reply = this.answer(bytes);
    if (!reply) return;
    const out = new Uint8Array(64);
    out.set(reply);
    setTimeout(() => {
      const event = { reportId, data: new DataView(out.buffer) };
      this.oninputreport?.(event);
      for (const fn of [...this.listeners]) fn(event);
    }, 1);
  }
}

/* CrinEar Protocol Max: 10 bands, WalkPlay protocol */
export class FakeWalkPlay extends Fake {
  constructor(props) {
    super({ vendorId: 0x3302, productId: 0x43cc, productName: 'Protocol Max', gain: 0, saved: 0, ...props });
    this.bands = Array.from({ length: 10 }, (_, i) => {
      const f = 31 * 2 ** i;
      return [...new Array(20).fill(i + 1), f & 255, f >> 8, 192, 0, 0, i === 2 ? 2 : 0, 2, 0, 101];
    });
  }
  answer(b) {
    if (b[0] === 1) {
      if (b[1] === 9) this.bands[b[4]] = b.slice(7, 36);
      if (b[1] === 3) this.gain = b[4];
      if (b[1] === 1) this.saved++;
      return null;
    }
    if (b[1] === 12) return [128, 12, 0, 48, 46, 55];
    if (b[1] === 3) return [128, 3, 2, 0, this.gain];
    if (b[1] === 9 && b.length < 5) { const r = new Array(36).fill(0); r[0] = 128; r[1] = 9; r[35] = 101; return r; }
    if (b[1] === 9) return [128, 9, 0, 0, b[4], 0, 0, ...this.bands[b[4]]];
    return null;
  }
}

/* FIIO KA17: 10 bands, three presets for the user, FiiO protocol */
export class FakeFiio extends Fake {
  constructor(props) {
    super({ vendorId: 0x2972, productId: 0x0093, productName: 'FIIO KA17', slot: 4, ...props });
    const flat = () => ({ gain: [0, 0], bands: Array.from({ length: 10 }, (_, i) => [i, 0, i === 1 ? 20 : 0, 0, 100 + i, 0, 100, 0]) });
    this.presets = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(id => [id, flat()]));
    this.live = structuredClone(this.presets[4]);
  }
  answer(b) {
    const cmd = b[4];
    if (b[0] === 0xaa) {
      if (cmd === 0x17) this.live.gain = b.slice(6, 8);
      if (cmd === 0x18) this.live.bands.length = b[6];
      if (cmd === 0x15) this.live.bands[b[6]] = b.slice(6, 14);
      if (cmd === 0x16) { this.slot = b[6]; this.live = structuredClone(this.presets[b[6]]); }
      if (cmd === 0x19) { this.slot = b[6]; this.presets[b[6]] = structuredClone(this.live); }
      return null;
    }
    const head = n => [0xbb, 0x0b, 0, 0, cmd, n];
    if (cmd === 0x16) return [...head(1), this.slot];
    if (cmd === 0x17) return [...head(2), ...this.live.gain];
    if (cmd === 0x18) return [...head(1), this.live.bands.length];
    if (cmd === 0x15) return [...head(8), ...this.live.bands[b[6]]];
    return null;
  }
}
