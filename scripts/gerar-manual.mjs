// Gera o manual do usuário em PDF (docs/manual-dashboard-loja.pdf) com capturas de tela reais do painel.
// As telas usam os dados fictícios de demonstração (?demo, loja 101): nada da loja de verdade aparece.
//
// Uso: com o painel rodando (`npm run dev`), em outro terminal:
//   node scripts/gerar-manual.mjs [http://localhost:5173]
// Etapas: 1) abre o Chrome/Edge sem janela, 2) fotografa o primeiro acesso e as páginas,
// 3) imprime docs/manual/manual.html em PDF. Só usa o que já vem no Node (fetch e WebSocket).
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const raiz = resolve(import.meta.dirname, '..')
const BASE = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '')
const PASTA_IMG = join(raiz, 'docs/manual/img')
const MANUAL_HTML = join(raiz, 'docs/manual/manual.html')
const SAIDA_PDF = join(raiz, 'docs/manual-dashboard-loja.pdf')
const PORTA = 9333
const LARGURA = 1440
const ALTURA = 900

const navegador = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean).find(existsSync)
if (!navegador) throw new Error('Chrome/Edge não encontrado; informe o caminho em CHROME_PATH.')

const esperar = ms => new Promise(r => setTimeout(r, ms))

// ---------- Chrome DevTools Protocol, o mínimo ----------
const perfil = mkdtempSync(join(tmpdir(), 'manual-'))
const chrome = spawn(navegador, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORTA}`, `--user-data-dir=${perfil}`, `--window-size=${LARGURA},${ALTURA}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: 'ignore' })
let ws
let proximo = 0
const pendentes = new Map()
const enviar = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++proximo
  pendentes.set(id, { res, rej })
  ws.send(JSON.stringify({ id, method, params, sessionId }))
})
const conectar = async () => {
  for (let i = 0; i < 50; i++) {
    try {
      const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${PORTA}/json/version`)).json()
      ws = new WebSocket(webSocketDebuggerUrl)
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
      ws.onmessage = ({ data }) => {
        const m = JSON.parse(data)
        if (!m.id || !pendentes.has(m.id)) return
        const { res, rej } = pendentes.get(m.id)
        pendentes.delete(m.id)
        if (m.error) rej(new Error(`${m.error.message} ${m.error.data || ''}`)); else res(m.result)
      }
      return
    } catch { await esperar(200) }
  }
  throw new Error('Não deu para conectar ao navegador.')
}

let sessao
const cdp = (method, params) => enviar(method, params, sessao)
const avaliar = async (expressao) => {
  const r = await cdp('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(`Erro na página: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`)
  return r.result?.value
}
const tamanho = async (largura, altura, escala = 1.5, celular = false) => cdp('Emulation.setDeviceMetricsOverride', { width: largura, height: altura, deviceScaleFactor: escala, mobile: celular })
const abrir = async (caminho, espera = 1800) => {
  await cdp('Page.navigate', { url: `${BASE}${caminho}` })
  await esperar(espera)
  await avaliar('document.fonts.ready.then(() => true)')
}
// Espera um texto aparecer na página (até `ms`).
const aguardarTexto = async (texto, ms = 30000) => {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    if (await avaliar(`document.body.textContent.includes(${JSON.stringify(texto)})`)) return
    await esperar(300)
  }
  throw new Error(`Texto não apareceu: ${texto}`)
}
// Clica no primeiro elemento clicável visível que contém o texto.
const clicar = async (texto, seletor = 'button, a, [role=tab], [role=menuitem], [role=radio], label') => {
  const ok = await avaliar(`(() => {
    const alvo = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(e => e.offsetParent !== null && e.textContent && e.textContent.trim().includes(${JSON.stringify(texto)}))
    if (!alvo) return false
    alvo.scrollIntoView({ block: 'center' }); alvo.click(); return true
  })()`)
  if (!ok) throw new Error(`Não achei para clicar: ${texto}`)
  await esperar(700)
}

// ---------- Fotos ----------
const fotos = []
const fotografar = async (nome, { seletor = null, margem = 12, alturaMax = 1400 } = {}) => {
  await avaliar('window.scrollTo(0, 0); true')
  let clip
  if (seletor) {
    const r = await avaliar(`(() => {
      const el = document.querySelector(${JSON.stringify(seletor)})
      if (!el) return null
      // Coordenadas da página com a rolagem no topo: barra fixa e abas grudadas não cobrem o recorte.
      const b = el.getBoundingClientRect()
      return { x: b.left + scrollX, y: b.top + scrollY, w: b.width, h: b.height }
    })()`)
    if (!r) throw new Error(`Elemento não encontrado para ${nome}: ${seletor}`)
    clip = { x: Math.max(0, r.x - margem), y: Math.max(0, r.y - margem), width: r.w + margem * 2, height: Math.min(r.h + margem * 2, alturaMax), scale: 1 }
  }
  await esperar(300)
  const { data } = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 86, captureBeyondViewport: Boolean(clip), ...(clip ? { clip } : {}) })
  writeFileSync(join(PASTA_IMG, `${nome}.jpg`), Buffer.from(data, 'base64'))
  fotos.push(nome)
  console.log('foto', nome)
}

// Endereço da auditoria mais recente de um tipo (ou cancelada) direto do banco do navegador.
const idAuditoria = (filtro) => avaliar(`new Promise((res) => {
  const req = indexedDB.open('dashboard_ti_db')
  req.onsuccess = () => {
    const t = req.result.transaction('auditorias').objectStore('auditorias').getAll()
    t.onsuccess = () => {
      const lista = t.result.filter(${filtro}).sort((a, b) => String(b.data).localeCompare(String(a.data)))
      res(lista[0]?.id ?? null)
    }
  }
})`)

const capturar = async () => {
  mkdirSync(PASTA_IMG, { recursive: true })
  await tamanho(LARGURA, ALTURA)

  // 1. Primeiro acesso (navegador novo, sem dados).
  await abrir('/', 2500)
  await aguardarTexto('Primeiro acesso')
  await fotografar('01-primeiro-acesso-loja', { seletor: '[aria-labelledby="primeiro-acesso-titulo"] section' })
  await avaliar(`(() => { const i = document.querySelector('[aria-labelledby="primeiro-acesso-titulo"] input'); i.value = '101'; i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await esperar(300)
  await fotografar('02-primeiro-acesso-loja-preenchido', { seletor: '[aria-labelledby="primeiro-acesso-titulo"] section' })
  await clicar('Próximo')
  await clicar('Claro', '[role=radio]')
  await fotografar('03-primeiro-acesso-tema', { seletor: '[aria-labelledby="primeiro-acesso-titulo"] section' })
  await clicar('Próximo')
  await fotografar('04-primeiro-acesso-backup', { seletor: '[aria-labelledby="primeiro-acesso-titulo"] section' })
  await clicar('Não consigo escolher', 'label')
  await clicar('Próximo')
  await fotografar('05-primeiro-acesso-rub', { seletor: '[aria-labelledby="primeiro-acesso-titulo"] section' })

  // 2. Dados de demonstração (loja 101, fictícia).
  await abrir('/?demo', 1000)
  await aguardarTexto('O que fazer agora', 90000)
  await esperar(2500)
  // Lembrete de backup do demo: "Depois" esconde nesta aba (as fotos ficam limpas).
  await clicar('Depois').catch(() => {})
  await fotografar('10-inicio')
  await avaliar(`(() => { const h = document.getElementById('titulo-atualizar-rub'); const s = h && h.closest('section'); if (s) s.id = 'manual-atualizar-rub'; return Boolean(s) })()`)
  await fotografar('11-inicio-atualizar-rub', { seletor: '#manual-atualizar-rub' })
  await fotografar('12-inicio-avisos-rub', { seletor: '#avisos-rub' })

  // 3. Auditorias.
  await abrir('/auditorias', 2500)
  await fotografar('20-auditorias-calendario')
  await clicar('Histórico', '[role=tab], button')
  await fotografar('21-auditorias-historico')
  await clicar('Coletores', '[role=tab], button')
  await fotografar('22-auditorias-coletores')

  const presenca = await idAuditoria("a => a.tipo === 'Presença' && !a.cancelamento")
  await abrir(`/auditoria/${presenca}`, 3000)
  await fotografar('23-detalhe-visao-geral')
  await abrir(`/auditoria/${presenca}?aba=mapa`, 3000)
  await fotografar('24-detalhe-mapa')
  await abrir(`/auditoria/${presenca}?aba=usuarios`, 3000)
  await fotografar('25-detalhe-usuarios')
  await abrir(`/auditoria/${presenca}?aba=dados`, 3000)
  await fotografar('26-detalhe-dados')

  const cancelada = await idAuditoria('a => Boolean(a.cancelamento)')
  if (cancelada) {
    await abrir(`/auditoria/${cancelada}`, 3000)
    await fotografar('27-detalhe-cancelada')
  }
  await abrir(`/auditoria/${presenca}`, 3000)
  await avaliar("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); true")
  await esperar(600)
  await avaliar(`(() => { const i = document.querySelector('input[type=search], [role=dialog] input'); if (!i) return false; i.value = 'cancelar'; i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await esperar(500)
  await avaliar(`(() => { const op = [...document.querySelectorAll('[role=option], li button, [role=dialog] button')].find(e => /Cancelar auditoria/.test(e.innerText)); if (op) op.click(); return Boolean(op) })()`)
  await esperar(800)
  await clicar('Falta de equipe', '[role=radio]')
  await fotografar('28-cancelar-auditoria', { seletor: '[role=dialog]' })
  await avaliar("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true")

  // 4. Análise.
  await abrir('/auditorias/analise', 3500)
  await fotografar('30-analise')
  await abrir('/auditorias/analise?aba=rub', 3000)
  await fotografar('31-analise-divergencias-rub')

  // 5. Vencimentos e Estoque.
  await abrir('/vencimentos', 3000)
  await fotografar('40-vencimentos')
  await abrir('/estoque', 3500)
  await fotografar('50-estoque')
  // Divisão de um cartão (Não achados: reincidências + falta na gôndola)
  await clicar('Não achados', 'button')
  await fotografar('51-estoque-cartao', { seletor: '[role=dialog]' })
  await avaliar("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true")
  await abrir('/estoque?aba=perdas', 3500)
  await fotografar('54-estoque-perdas')
  await abrir('/estoque?aba=nao-vinculados', 3500)
  await fotografar('52-estoque-nao-vinculados')
  await abrir('/estoque?aba=onde-agir', 3500)
  await fotografar('53-estoque-onde-agir')

  // 6. Ferramentas: busca rápida, tutorial, configurações.
  await abrir('/', 2500)
  await avaliar("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); true")
  await esperar(700)
  await fotografar('60-busca-rapida')
  await avaliar("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true")
  await abrir('/', 2500)
  await clicar('Tutorial')
  await clicar('Atualização pelo RUB', '[aria-label="Tópicos do tutorial"] button')
  await fotografar('61-tutorial')
  await abrir('/', 2500)
  await avaliar("window.dispatchEvent(new CustomEvent('abrir-configuracoes')); true")
  await esperar(900)
  await fotografar('62-configuracoes')
  await abrir('/', 2500)
  await avaliar("window.dispatchEvent(new CustomEvent('abrir-configuracoes', { detail: 'dados' })); true")
  await esperar(900)
  await fotografar('63-configuracoes-backup', { seletor: '[role=dialog]' })

  // 7. Celular.
  await tamanho(390, 844, 2, true)
  await abrir('/', 3000)
  await fotografar('70-celular-inicio')
  await tamanho(LARGURA, ALTURA)
}

const imprimir = async () => {
  // O Page.printToPDF pelo protocolo trava no Chrome sem janela; a impressão pela linha de comando não.
  // Rodapé e número da página vêm do próprio manual.html (@page com @bottom-left/@bottom-right).
  const perfilPdf = mkdtempSync(join(tmpdir(), 'manual-pdf-'))
  try {
    execFileSync(navegador, ['--headless=new', '--disable-gpu', `--user-data-dir=${perfilPdf}`, '--allow-file-access-from-files', '--no-pdf-header-footer', '--virtual-time-budget=8000', `--print-to-pdf=${SAIDA_PDF}`, pathToFileURL(MANUAL_HTML).href], { stdio: 'ignore', timeout: 120000 })
  } finally {
    try { rmSync(perfilPdf, { recursive: true, force: true }) } catch {}
  }
  console.log('PDF gerado:', SAIDA_PDF)
}

try {
  await conectar()
  const { targetId } = await enviar('Target.createTarget', { url: 'about:blank' })
  sessao = (await enviar('Target.attachToTarget', { targetId, flatten: true })).sessionId
  await cdp('Page.enable')
  await cdp('Runtime.enable')
  if (!process.argv.includes('--so-pdf')) await capturar()
} finally {
  try { ws?.close() } catch {}
  chrome.kill()
  await esperar(500)
  try { rmSync(perfil, { recursive: true, force: true }) } catch {}
}

if (!process.argv.includes('--so-fotos')) await imprimir()
