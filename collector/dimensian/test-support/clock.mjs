// Pré-carregado com --import: a rotina passa a achar que o relógio do Mac marca FAKE_NOW.
const real = Date.now, offset = Date.parse(process.env.FAKE_NOW) - real();
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(real() + offset); }
  static now() { return real() + offset; }
};
