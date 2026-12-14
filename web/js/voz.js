// Lupa: pedido falado. Transcrição ao vivo pela ElevenLabs (Scribe realtime), com o ditado do navegador
// como reserva (sem chave, sem login ou se a conexão cair).
//
// O servidor guarda a chave e entrega só um token de uso único; o navegador manda o áudio direto para a
// ElevenLabs em PCM 16 kHz, pedaços de 100 ms, e recebe o texto parcial (muda enquanto a pessoa fala) e o
// confirmado (fecha um trecho quando ela faz uma pausa).

import { api } from './api.js';

const URL_WS = 'wss://api.elevenlabs.io/v1/speech-to-text/realtime';
const TAXA = 16000;

// o worklet roda fora da thread da tela: só copia o áudio e mede o volume
const WORKLET = `
class Captura extends AudioWorkletProcessor {
  process(entradas) {
    const canal = entradas[0] && entradas[0][0];
    if (canal) {
      let soma = 0;
      for (let i = 0; i < canal.length; i++) soma += canal[i] * canal[i];
      this.port.postMessage({ amostras: canal.slice(0), nivel: Math.sqrt(soma / canal.length) });
    }
    return true;
  }
}
registerProcessor('lupa-captura', Captura);`;

function paraBase64(int16) {
  const bytes = new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;

/** O navegador consegue ouvir? (ElevenLabs precisa de microfone e WebSocket; a reserva, da API de fala). */
export const vozDisponivel = () => Boolean(navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode) || Boolean(Reconhecimento);

/**
 * Começa a ouvir.
 * @param {object} o
 * @param {(texto:string, parcial:string) => void} o.aoTexto  texto confirmado até agora + trecho ainda mudando
 * @param {(nivel:number) => void} [o.aoNivel]                 volume de 0 a 1, para a animação do botão
 * @param {(motor:'elevenlabs'|'navegador') => void} [o.aoComecar]
 * @param {(erro:string|null) => void} [o.aoParar]
 * @returns {Promise<{ parar: () => Promise<void> }>}
 */
export async function ouvir({ aoTexto, aoNivel = () => {}, aoComecar = () => {}, aoParar = () => {} }) {
  let token = null;
  try {
    const r = await api.tokenDeVoz();
    if (r?.disponivel) token = r.token;
  } catch { /* sem servidor de voz: vai pelo navegador */ }
  if (token && navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode) {
    try {
      return await ouvirElevenLabs(token, { aoTexto, aoNivel, aoComecar, aoParar });
    } catch (e) {
      if (e?.name === 'NotAllowedError') throw new Error('Libere o microfone para falar o pedido.');
      /* a conexão falhou: tenta o ditado do navegador */
    }
  }
  if (Reconhecimento) return ouvirNavegador({ aoTexto, aoComecar, aoParar });
  throw new Error('Este navegador não consegue ouvir. Digite o pedido.');
}

async function ouvirElevenLabs(token, { aoTexto, aoNivel, aoComecar, aoParar }) {
  const microfone = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  // na taxa do próprio aparelho (o Firefox não liga microfone a um contexto de outra taxa); a conversão para 16 kHz é aqui
  const ctx = new AudioContext();
  const passo = ctx.sampleRate / TAXA;
  const urlWorklet = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(urlWorklet);
  URL.revokeObjectURL(urlWorklet);

  const q = new URLSearchParams({
    model_id: 'scribe_v2_realtime', token, language_code: 'pt', audio_format: 'pcm_16000', commit_strategy: 'vad',
  });
  const ws = new WebSocket(`${URL_WS}?${q}`);
  await new Promise((ok, falha) => {
    const t = setTimeout(() => falha(new Error('tempo')), 8000);
    ws.onopen = () => { clearTimeout(t); ok(); };
    ws.onerror = () => { clearTimeout(t); falha(new Error('conexão')); };
  });

  let confirmado = '';
  let parcial = '';
  let encerrado = false;
  let aoConfirmarFinal = null;
  const juntar = (a, b) => (a && b ? `${a} ${b}` : a || b).replace(/\s+/g, ' ').trim();

  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch { return; }
    if (m.message_type === 'partial_transcript') {
      parcial = m.text || '';
      aoTexto(confirmado, parcial);
    } else if (m.message_type === 'committed_transcript' || m.message_type === 'committed_transcript_with_timestamps') {
      confirmado = juntar(confirmado, m.text || '');
      parcial = '';
      aoTexto(confirmado, '');
      aoConfirmarFinal?.();
    } else if (/error|exceeded|throttled|rate_limited/.test(m.message_type || '')) {
      fechar(m.message_type === 'quota_exceeded' ? 'A cota de voz acabou. Digite o pedido.' : 'A transcrição falhou. Tente de novo ou digite.');
    }
  };
  ws.onclose = () => { if (!encerrado) fechar(null); };

  const fonte = ctx.createMediaStreamSource(microfone);
  const no = new AudioWorkletNode(ctx, 'lupa-captura');
  const PEDACO = TAXA / 10; // 100 ms
  let fila = new Int16Array(PEDACO);
  let cheio = 0;
  let pos = 0; // posição fracionária da próxima amostra de 16 kHz dentro do bloco que chegou
  no.port.onmessage = ({ data }) => {
    aoNivel(Math.min(1, data.nivel * 6));
    const a = data.amostras;
    for (; pos < a.length; pos += passo) {
      const i0 = Math.floor(pos);
      const fr = pos - i0;
      const amostra = i0 + 1 < a.length ? a[i0] * (1 - fr) + a[i0 + 1] * fr : a[i0];
      const v = Math.max(-1, Math.min(1, amostra));
      fila[cheio++] = v < 0 ? v * 0x8000 : v * 0x7fff;
      if (cheio === PEDACO) {
        if (ws.readyState === 1) ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: paraBase64(fila), commit: false, sample_rate: TAXA }));
        fila = new Int16Array(PEDACO);
        cheio = 0;
      }
    }
    pos -= a.length;
  };
  fonte.connect(no);
  aoComecar('elevenlabs');

  function fechar(erro) {
    if (encerrado) return;
    encerrado = true;
    no.port.onmessage = null;
    try { fonte.disconnect(); no.disconnect(); } catch { /* já desligado */ }
    microfone.getTracks().forEach((t) => t.stop());
    ctx.close().catch(() => {});
    if (ws.readyState <= 1) ws.close();
    aoNivel(0);
    aoParar(erro);
  }

  return {
    async parar() {
      if (encerrado) return;
      // fecha o último trecho e espera a confirmação dele (no máximo 1,5 s)
      if (ws.readyState === 1) {
        const resto = fila.subarray(0, cheio);
        ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: paraBase64(resto), commit: true, sample_rate: TAXA }));
        await new Promise((ok) => { aoConfirmarFinal = ok; setTimeout(ok, 1500); });
      }
      if (parcial) { confirmado = juntar(confirmado, parcial); aoTexto(confirmado, ''); }
      fechar(null);
    },
  };
}

function ouvirNavegador({ aoTexto, aoComecar, aoParar }) {
  const rec = new Reconhecimento();
  rec.lang = 'pt-BR';
  rec.continuous = true;
  rec.interimResults = true;
  let confirmado = '';
  let parado = false;
  rec.onresult = (ev) => {
    let parcial = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) confirmado = `${confirmado} ${r[0].transcript}`.replace(/\s+/g, ' ').trim();
      else parcial += r[0].transcript;
    }
    aoTexto(confirmado, parcial.trim());
  };
  rec.onerror = (ev) => {
    if (ev.error === 'not-allowed') { parado = true; aoParar('Libere o microfone para falar o pedido.'); }
  };
  rec.onend = () => { if (!parado) { parado = true; aoParar(null); } };
  rec.start();
  aoComecar('navegador');
  return Promise.resolve({
    async parar() { if (!parado) rec.stop(); },
  });
}
