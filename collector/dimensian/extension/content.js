const send = (m) => new Promise((ok) => chrome.runtime.sendMessage(m, (r) => ok(chrome.runtime.lastError ? null : r)));

(async () => {
  const job = await send({ type: 'job' });
  if (!job) return;

  // Desafio do Cloudflare: não tenta resolver. Avisa, e a página recarrega sozinha depois que a pessoa libera.
  if (/just a moment|um momento|attention required/i.test(document.title) || document.querySelector('#challenge-form, #challenge-running, script[src*="/cdn-cgi/challenge-platform/"][src*="orchestrate"]')) {
    return void send({ type: 'challenge' });
  }

  const option = document.querySelector(`select option[value="${job.world}"]`);
  if (option && !option.textContent.includes(job.name)) return void send({ type: 'error', message: `O mundo ${job.world} agora é "${option.textContent}", e não ${job.name}.` });

  try {
    const res = await fetch(`/api/killstats?world=${job.world}`, { credentials: 'same-origin', cache: 'no-store' });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch {
      if (!res.headers.get('cf-mitigated') && !/challenge-platform|just a moment|um momento/i.test(text)) {
        return void send({ type: 'error', message: `O Rubinot está fora do ar ou com erro (HTTP ${res.status}). Tento de novo no próximo horário.` });
      }
      // A API pode ser desafiada mesmo com a página aberta. Recarrega uma vez para o desafio aparecer na tela.
      await send({ type: 'challenge', status: res.status });
      if (!sessionStorage.getItem('coleta-recarregou')) { sessionStorage.setItem('coleta-recarregou', '1'); setTimeout(() => location.reload(), 2000); }
      return;
    }
    if (!res.ok || !Array.isArray(data.entries)) return void send({ type: 'error', message: `Resposta inesperada do Rubinot (HTTP ${res.status}).` });
    sessionStorage.removeItem('coleta-recarregou');
    await send({ type: 'reading', id: job.id, t: Date.now(), entries: data.entries.map((e) => [e.race_name, e.creatures_killed_24h, e.creatures_killed_7d]) });
  } catch (e) {
    await send({ type: 'error', message: e instanceof TypeError ? 'Não consegui falar com o Rubinot. Confira a internet; tento de novo no próximo horário.' : `Falha ao ler o Rubinot: ${e.message}` });
  }
})();
