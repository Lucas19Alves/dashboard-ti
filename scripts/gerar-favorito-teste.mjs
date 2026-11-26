// Gera docs/favorito-teste.html a partir de scripts/rub-favorito-teste.js.
// Uso: node scripts/gerar-favorito-teste.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

const fonte = readFileSync(new URL('./rub-favorito-teste.js', import.meta.url), 'utf8')
const { code } = transformSync(fonte, { minify: true, target: 'es2019' })
const favorito = 'javascript:' + code.trim().replace(/;$/, '')
if (favorito.includes('\n')) throw new Error('O favorito precisa ficar numa linha só.')

const escapar = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Favorito de teste</title>
<style>
  body { font: 16px/1.6 Arial, sans-serif; color: #222; background: #f6f5fb; margin: 0; padding: 24px 16px; }
  main { max-width: 760px; margin: 0 auto; background: #fff; border: 1px solid #ddd8f0; border-radius: 12px; padding: 24px 28px; }
  h1 { font-size: 22px; color: #3c2f7a; margin-top: 0; }
  h2 { font-size: 17px; color: #3c2f7a; margin-top: 28px; }
  .favorito { display: inline-block; background: #5b4a9e; color: #fff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: bold; cursor: grab; }
  textarea { width: 100%; height: 110px; font: 12px monospace; box-sizing: border-box; }
  button { background: #5b4a9e; color: #fff; border: 0; border-radius: 6px; padding: 8px 14px; cursor: pointer; font-size: 14px; }
  li { margin: 4px 0; }
  .nota { color: #555; font-size: 14px; }
</style>
</head>
<body>
<main>
<h1>Favorito de teste: "Atualizar painel"</h1>
<p>Este favorito <b>não lê nem altera dados</b>. Ele só confere se este computador permite o fluxo da opção A e mostra o resultado num quadro em cima do RUB.</p>

<h2>1. Mostre a barra de favoritos</h2>
<p>No Chrome ou no Edge, aperte <b>Ctrl + Shift + B</b> até aparecer a barra logo abaixo do endereço.</p>

<h2>2. Crie o favorito (escolha um jeito)</h2>
<p><b>Jeito A, arrastar:</b> segure o botão abaixo e arraste até a barra de favoritos.</p>
<p><a class="favorito" href="${escapar(favorito)}" onclick="alert('Não clique aqui: arraste este botão até a barra de favoritos. Depois use-o com o RUB aberto.');return false">Atualizar painel (teste)</a></p>
<p><b>Jeito B, colar:</b> se arrastar não funcionar:</p>
<ol>
  <li>Copie o texto abaixo (botão "Copiar").</li>
  <li>Clique com o botão direito na barra de favoritos e escolha <b>Adicionar página…</b> (Chrome) ou <b>Adicionar favorito</b> (Edge).</li>
  <li>Em <b>Nome</b>, escreva <i>Atualizar painel (teste)</i>. Em <b>URL</b>, cole o texto e salve.</li>
</ol>
<textarea id="codigo" readonly>${escapar(favorito)}</textarea>
<p><button onclick="navigator.clipboard.writeText(document.getElementById('codigo').value).then(()=>this.textContent='Copiado!')">Copiar</button></p>

<h2>3. Teste</h2>
<ol>
  <li>Abra o RUB e faça login normalmente.</li>
  <li>Com a tela do RUB aberta, clique em <b>Atualizar painel (teste)</b> na barra de favoritos.</li>
  <li>Um quadro aparece no canto da tela com 5 conferências. Em até 12 segundos ele mostra o resultado final.</li>
</ol>
<p class="nota">Se o navegador avisar que bloqueou um pop-up, isso já é uma resposta do teste: anote e libere pop-ups para o endereço do RUB. O teste também abre o painel numa aba nova, porque é o que a versão real fará.</p>
<p class="nota">Se nada acontecer ao clicar no favorito, o computador bloqueia favoritos com comando. Nesse caso, seguimos pela opção B (arquivo) ou C (extensão).</p>
</main>
</body>
</html>
`
writeFileSync(new URL('../docs/favorito-teste.html', import.meta.url), html)
console.log('docs/favorito-teste.html gerado; favorito com', favorito.length, 'caracteres')
