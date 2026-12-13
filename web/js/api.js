// Lupa: conversa com o servidor local.

async function pedir(caminho, opcoes) {
  let r;
  try {
    r = await fetch(caminho, opcoes);
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw Object.assign(new Error('O servidor da Lupa não respondeu. Ele ainda está ligado?'), { rede: true });
  }
  let corpo = null;
  try { corpo = await r.json(); } catch { /* resposta sem JSON */ }
  if (!r.ok) throw Object.assign(new Error(corpo?.erro || `Erro ${r.status}`), { status: r.status });
  return corpo;
}

function consulta(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') q.set(k, v);
  const txt = q.toString();
  return txt ? `?${txt}` : '';
}

const enviar = (caminho, corpo) => pedir(caminho, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(corpo || {}),
});

export const api = {
  estado: () => pedir('/api/estado'),
  ofertas: (p, signal) => pedir(`/api/ofertas${consulta(p)}`, { signal }),
  busca: (q, mercado, signal) => pedir(`/api/busca${consulta({ q, mercado })}`, { signal }),
  produto: (fonte, item, signal) => pedir(`/api/produto${consulta({ fonte, item })}`, { signal }),
  cidades: () => pedir('/api/cidades'),
  lojas: (cidade) => pedir(`/api/lojas${consulta({ cidade })}`),
  praca: (corpo) => enviar('/api/praca', corpo),
  coletar: (corpo) => enviar('/api/coletar', corpo),
};
