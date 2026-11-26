/* Favorito de teste: confere se um PC da loja permite o fluxo da opção A.
   Não lê nem altera dados do RUB. Mostra um quadro com 5 conferências.
   O arquivo docs/favorito-teste.html é gerado a partir deste (scripts/gerar-favorito-teste.mjs). */
(() => {
  const PAINEL = 'https://dashboard-ti-five.vercel.app/'
  const anterior = document.getElementById('teste-favorito-painel')
  if (anterior) anterior.remove()

  /* 5. abrir o painel tem de ser a primeira coisa: o navegador só deixa abrir aba logo após o clique */
  const aba = window.open(PAINEL, '_blank')

  const caixa = document.createElement('div')
  caixa.id = 'teste-favorito-painel'
  caixa.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;width:380px;background:#fff;color:#222;border:2px solid #5b4a9e;border-radius:10px;padding:14px 16px;font:14px/1.5 Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)'
  const titulo = document.createElement('div')
  titulo.textContent = 'Teste do favorito "Atualizar painel"'
  titulo.style.cssText = 'font-weight:bold;font-size:16px;color:#3c2f7a'
  const lista = document.createElement('ul')
  lista.style.cssText = 'margin:8px 0;padding-left:18px'
  const final = document.createElement('div')
  final.style.cssText = 'margin:6px 0 10px;font-weight:bold'
  const fechar = document.createElement('button')
  fechar.textContent = 'Fechar'
  fechar.style.cssText = 'background:#5b4a9e;color:#fff;border:0;border-radius:6px;padding:6px 14px;cursor:pointer'
  fechar.onclick = () => caixa.remove()
  caixa.append(titulo, lista, final, fechar)
  document.body.appendChild(caixa)

  const linha = texto => {
    const li = document.createElement('li')
    const marcar = (ok, t) => { li.textContent = (ok ? 'OK: ' : 'FALHOU: ') + t; li.style.color = ok ? '#1b6e2a' : '#b00020'; return ok }
    li.textContent = 'Verificando: ' + texto
    li.style.color = '#666'
    lista.appendChild(li)
    return marcar
  }

  /* 1. se este quadro apareceu, o computador permite favoritos com comando */
  linha('favorito')(true, 'o computador permite rodar o favorito')

  /* 2. a página é do RUB? */
  const rub = linha('página do RUB')
  const testeRub = fetch('/rest/ping').then(r => r.json()).then(
    j => rub(Array.isArray(j), Array.isArray(j) ? 'esta página é do RUB (' + location.host + ')' : 'esta página não é do RUB'),
    () => rub(false, 'esta página não é do RUB (' + location.host + ')')
  )

  /* 3. sessão logada: espera a próxima conexão da página (a cada 5 s) e só confere se o login existe */
  const sessao = linha('sessão logada (até 12 s)')
  const testeSessao = new Promise(resolve => {
    const P = XMLHttpRequest.prototype
    const original = P.setRequestHeader
    const limite = setTimeout(() => { P.setRequestHeader = original; resolve(sessao(false, 'nenhuma sessão: faça login no RUB e clique de novo')) }, 12000)
    P.setRequestHeader = function (k, v) {
      if (/^authorization$/i.test(k) && v) { P.setRequestHeader = original; clearTimeout(limite); resolve(sessao(true, 'sessão logada encontrada')) }
      return original.apply(this, arguments)
    }
  })

  /* 4. o computador alcança o painel na internet? (carrega a imagem de prévia do painel) */
  const internet = linha('acesso ao painel na internet')
  const testeInternet = new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(internet(true, 'o painel na internet responde'))
    img.onerror = () => resolve(internet(false, 'não alcançou ' + PAINEL + ' (rede ou bloqueio)'))
    img.src = PAINEL + 'og-image.png?teste=' + Date.now()
  })

  /* 5. resultado da aba aberta no início */
  const testeAba = linha('abrir o painel em outra aba')(Boolean(aba), aba ? 'o navegador abriu o painel em outra aba' : 'o navegador bloqueou a nova aba (liberar pop-ups para este endereço)')

  Promise.all([testeRub, testeSessao, testeInternet]).then(r => {
    const tudo = r.every(Boolean) && testeAba
    final.textContent = tudo ? 'Tudo certo: este computador permite a opção A.' : 'Há itens com falha: me mande uma foto deste quadro.'
    final.style.color = tudo ? '#1b6e2a' : '#b00020'
  })
})()
