// Datas sempre como 'AAAA-MM-DD' no fuso de São Paulo: um "dia" de preço é o dia local da loja.

const fmtDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
});
const fmtHora = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false,
});

export const hojeSP = (d = new Date()) => fmtDia.format(d);
export const horaSP = (d = new Date()) => Number(fmtHora.format(d)) % 24;

// dia -> número de dias desde 1970 (para contas de intervalo sem fuso no meio)
export const diaNum = (s) =>
  Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
export const numDia = (n) => new Date(n * 86400000).toISOString().slice(0, 10);

export const diffDias = (a, b) => diaNum(b) - diaNum(a); // b - a
export const somaDias = (s, n) => numDia(diaNum(s) + n);

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const diaCurto = (s) => `${+s.slice(8, 10)}/${MESES[+s.slice(5, 7) - 1]}`;
