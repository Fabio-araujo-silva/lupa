#!/usr/bin/env node
// "Build" da Vercel: não há o que compilar (a tela é web/ como está). Só confere que os módulos das
// funções carregam, para um erro de digitação derrubar o deploy em vez do site.

await import('../src/app.js');
await import('../src/coleta.js');
await import('../src/nuvem.js');
console.log('Módulos da Lupa carregam. A tela sai de web/ sem build.');
