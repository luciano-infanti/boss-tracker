// Ponte entre a página e a rotina do Mac. A rotina abre um servidor local só enquanto espera uma leitura;
// se ele não responder, ninguém pediu coleta e a extensão fica quieta.
const LOCAL = 'http://127.0.0.1:48653';

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  (async () => {
    try {
      if (msg.type === 'job') return reply(await (await fetch(`${LOCAL}/job`)).json());
      const r = await fetch(`${LOCAL}/report`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(msg) });
      const out = await r.json();
      reply(out);
      if (out.close && sender.tab?.url?.endsWith('#coleta')) chrome.tabs.remove(sender.tab.id);
    } catch { reply(null); }
  })();
  return true;
});
