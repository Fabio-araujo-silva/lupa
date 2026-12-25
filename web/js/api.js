// Lupa: conversa com o servidor (o do PC ou a função da Vercel).
// No site público, quem entrou com o Google manda o token da vitrine em cada pedido (FaLogin.fetch).

const conta = () => (window.FaLogin && window.FaLogin.usuario() ? window.FaLogin : null);

async function pedir(caminho, opcoes) {
  let r;
  try {
    const login = conta();
    r = await (login ? login.fetch(caminho, opcoes) : fetch(caminho, opcoes));
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw Object.assign(new Error(location.hostname === '127.0.0.1' || location.hostname === 'localhost'
      ? 'O servidor da Lupa não respondeu. Ele ainda está ligado?'
      : 'A Lupa não respondeu. Confira a internet e tente de novo.'), { rede: true });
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

/** Login com Google (pela vitrine fabio-araujo). null quando o script não carregou (PC sem internet). */
export const login = {
  disponivel: () => Boolean(window.FaLogin),
  usuario: () => (window.FaLogin ? window.FaLogin.usuario() : null),
  entrar: () => window.FaLogin?.entrar(),
  sair: () => window.FaLogin?.sair(),
};

export const api = {
  estado: () => pedir('/api/estado'),
  ofertas: (p, signal) => pedir(`/api/ofertas${consulta(p)}`, { signal }),
  busca: (p, signal) => pedir(`/api/busca${consulta(p)}`, { signal }),
  produto: (p, signal) => pedir(`/api/produto${consulta(p)}`, { signal }),
  // na loja, com o produto na mão
  codigo: (p, signal) => pedir(`/api/codigo${consulta(p)}`, { signal }),
  similares: (p, signal) => pedir(`/api/similares${consulta(p)}`, { signal }),
  cidades: () => pedir('/api/cidades'),
  lojas: (cidade) => pedir(`/api/lojas${consulta({ cidade })}`),
  praca: (corpo) => enviar('/api/praca', corpo),
  coletar: (corpo) => enviar('/api/coletar', corpo),
  // agente do carrinho
  entender: (texto, tipo) => enviar('/api/carrinho/entender', { texto, tipo }),
  montar: (corpo) => enviar('/api/carrinho/montar', corpo),
  tokenDeVoz: () => enviar('/api/voz/token'),
};
