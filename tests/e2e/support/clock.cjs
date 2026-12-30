// Carregado com `node --require` só nos processos de teste: desloca o relógio do servidor em um valor fixo,
// para "morto hoje" existir a qualquer hora em que a suíte rode (entre 10h e 10h45 ainda não haveria leitura do dia).
const offset = Number(process.env.E2E_CLOCK_OFFSET ?? 0);
if (offset) {
  const Real = Date;
  globalThis.Date = class Date extends Real {
    static parse = Real.parse; // o Next copia só as propriedades próprias da classe
    static UTC = Real.UTC;
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + offset); }
    static now() { return Real.now() + offset; }
  };
  // o Next mede a idade das páginas por aqui; sem isto todas nasceriam vencidas
  Object.defineProperty(performance, 'timeOrigin', { value: performance.timeOrigin + offset });
}
