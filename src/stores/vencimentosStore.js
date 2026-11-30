import { defineStore } from 'pinia'
import { ref, computed, shallowRef, watch } from 'vue'
import { db } from '../db/appDb'
import { registrarAlteracao } from '../utils/backup/lembreteBackup'
import { lerPlanilha } from '../utils/planilha'
import { useRubStore } from './rubStore'
import { lotesDeValidade } from '../rub/extras'
import { aplicarLotes } from '../utils/estoque/lotesValidade'
import { classificarPrazo, totaisDePrazo } from '../utils/estoque/prazoValidade'
import { fotoDasValidades } from '../utils/estoque/historicoValidades'
import { hojeISO } from '../utils/data'

export const useVencimentosStore = defineStore('vencimentos', () => {
  // Linhas como vieram da planilha (é o que fica guardado).
  const brutos = ref([])
  // O que as telas usam: cada linha com a quantidade do seu lote, quando o RUB trouxe os lotes
  // (a planilha traz o estoque inteiro do produto em cada validade).
  const rub = useRubStore()
  const lotes = computed(() => lotesDeValidade(rub.lista('validadeLotes')))
  const itens = computed(() => aplicarLotes(brutos.value, lotes.value))
  const analise = computed(() => (brutos.value.length ? analisar(itens.value) : null))

  // --- Histórico: uma foto por dia da lista de validades (com a quantidade de cada lote) ---
  const fotos = shallowRef([]) // resumo: [{ id, data, salvaEm, total }]
  const carregarFotos = async () => {
    try { fotos.value = (await db.validadeFotos.toArray()).sort((a, b) => a.data.localeCompare(b.data)) } catch (e) { console.error('Erro ao carregar o histórico das validades', e) }
  }
  // A foto de hoje é refeita a cada importação e quando chegam os lotes do RUB (vale a última do dia).
  const guardarFotoDoDia = async () => {
    const f = fotoDasValidades(itens.value, hojeISO())
    if (!f.total) return
    const { itens: lotesDaFoto, ...meta } = f
    try {
      await db.transaction('rw', db.validadeFotos, db.validadeFotoItens, async () => {
        await db.validadeFotos.put(meta)
        await db.validadeFotoItens.put({ id: f.id, itens: lotesDaFoto })
      })
      await carregarFotos()
    } catch (e) { console.error('Erro ao guardar a foto das validades', e) }
  }
  watch(lotes, () => { if (brutos.value.length && fotos.value.some(f => f.id === hojeISO())) guardarFotoDoDia() })
  // Lotes de todas as fotos (a aba Histórico e a ficha do item). `desde` (AAAA-MM-DD) limita às recentes.
  const itensDasFotos = async ({ desde = '' } = {}) => {
    const lista = fotos.value.filter(f => !desde || f.data >= desde)
    const registros = await db.validadeFotoItens.bulkGet(lista.map(f => f.id))
    return lista.map((f, k) => ({ ...f, itens: registros[k]?.itens || [] }))
  }
  const apagarFoto = async (id) => {
    await db.transaction('rw', db.validadeFotos, db.validadeFotoItens, async () => {
      await db.validadeFotos.delete(id)
      await db.validadeFotoItens.delete(id)
    })
    await carregarFotos()
    registrarAlteracao('foto das validades apagada')
  }

  const parseDateBR = (valor) => {
    if (!valor) return null
    // A planilha entrega a data como meia-noite no horário universal: o dia vem das partes UTC
    // (lido no fuso de Brasília, voltaria para o dia anterior).
    const doDiaUTC = d => (isNaN(d.getTime()) ? null : new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    if (valor instanceof Date) return doDiaUTC(valor)
    if (typeof valor === 'number') return doDiaUTC(new Date(Math.round((valor - 25569) * 86400 * 1000)))
    const str = String(valor).trim()
    const m = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/)
    if (m) {
      const d = parseInt(m[1], 10)
      const mo = parseInt(m[2], 10) - 1
      const y = parseInt(m[3], 10)
      return new Date(y, mo, d)
    }
    return null
  }

  const toISODate = (d) => {
    if (!(d instanceof Date) || isNaN(d)) return ''
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }

  const diffDias = (date, base = new Date()) => {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) return null
    // Zerar horas para comparação apenas de datas
    const d1 = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    const d2 = new Date(base.getFullYear(), base.getMonth(), base.getDate())
    const ms = d1.getTime() - d2.getTime()
    return Math.round(ms / (1000 * 60 * 60 * 24))
  }

  const extrairNumeroEstoque = (valor) => {
    if (valor == null) return 0
    if (typeof valor === 'number') return valor
    let s = String(valor).trim()
    s = s.replace(/^###\s*/, '')
    s = s.replace(/KG/gi, '')
    s = s.replace(',', '.')
    const m = s.match(/-?\d+(\.\d+)?/)
    if (!m) return 0
    const n = parseFloat(m[0])
    return isNaN(n) ? 0 : n
  }


  const carregarVencimentosPersistidos = async () => {
    try {
      const registros = await db.vencimentos.toArray()
      // Prazo recalculado para hoje (o guardado é do dia da importação).
      brutos.value = registros.map((r) => {
        const validade = r._validadeDate ? new Date(r._validadeDate) : null
        const dias = diffDias(validade)
        return {
          ...r,
          _validadeDate: validade,
          _revalidacaoDate: r._revalidacaoDate ? new Date(r._revalidacaoDate) : null,
          _ultimaCompraDate: r._ultimaCompraDate ? new Date(r._ultimaCompraDate) : null,
          _diasParaVencer: dias,
          _prazo: classificarPrazo(dias, r._situacao)
        }
      })
    } catch (e) {
      console.error('Erro ao carregar vencimentos do IndexedDB', e)
    }
    await carregarFotos()
    // Validades guardadas antes do histórico existir: viram a primeira foto.
    if (brutos.value.length && !fotos.value.length) await guardarFotoDoDia()
  }

  const processarExcelVencimentos = async (file) => {
    const { linhas } = await lerPlanilha(file)

    const resultado = linhas.map((row) => {
      const situacao = row['Situação'] || ''
      const validade = parseDateBR(row['Data de validade'])
      const revalidacao = parseDateBR(row['Data de revalidação'])
      const ultimaCompra1 = parseDateBR(row['Última compra'])
      const ultimaCompra2 = parseDateBR(row['Ultima compra']) || ultimaCompra1
      const dias = diffDias(validade)
      const estoque = extrairNumeroEstoque(row['Estoque atual'])
      const setor = row['Classe de Produto Raiz'] || row['Setor'] || 'Não especificado'
      const fornecedor = row['Fornecedor'] || ''
      const local = row['Locais'] || row['Local'] || ''
      const codigo = row['Código'] || row['Codigo'] || ''
      const produto = row['Produto'] || ''
      const usuario = row['Usuário'] || row['Usuario'] || ''
      // Mesma regra do RUB: a situação da linha manda; validade hoje já é vencida.
      const statusPrazo = classificarPrazo(dias, situacao)

      return {
        ...row,
        _situacao: String(situacao),
        _validadeDate: validade,
        _validadeISO: toISODate(validade),
        _diasParaVencer: dias,
        _prazo: statusPrazo,
        _revalidacaoDate: revalidacao,
        _ultimaCompraDate: ultimaCompra2,
        _estoque: estoque,
        _setor: String(setor).trim(),
        _fornecedor: String(fornecedor).trim(),
        _local: String(local).trim(),
        _codigo: codigo,
        _produto: produto,
        _usuario: usuario
      }
    })

    brutos.value = resultado
    try {
      await db.vencimentos.clear()
      const ids = await db.vencimentos.bulkAdd(resultado, { allKeys: true })
      ids.forEach((id, indice) => { resultado[indice].id = id })
      registrarAlteracao('vencimentos importados')
    } catch (e) {
      console.error('Erro ao salvar vencimentos no IndexedDB', e)
    }
    await guardarFotoDoDia()
    return resultado
  }

  const analisar = (lista) => {
    const dados = Array.isArray(lista) ? lista : itens.value
    // Totais como o quadro Validade do RUB: vencidas (com as de validade hoje) e em risco (até 3 dias).
    const { total, vencidos, ate3 } = totaisDePrazo(dados)
    const porSetor = {}
    const porFornecedor = {}

    for (const item of dados) {
      const prazo = item._prazo
      const setor = item._setor || 'Não especificado'
      if (!porSetor[setor]) {
        porSetor[setor] = { total: 0, vencidos: 0, ate3: 0, futuro: 0, itens: [] }
      }
      porSetor[setor].total++
      porSetor[setor][prazo] = (porSetor[setor][prazo] || 0) + 1
      porSetor[setor].itens.push(item)

      const forn = item._fornecedor || '—'
      if (!porFornecedor[forn]) porFornecedor[forn] = 0
      porFornecedor[forn]++
    }

    return {
      total,
      vencidos,
      ate3,
      porSetor,
      porFornecedor
    }
  }

  const setores = computed(() => {
    const s = new Set()
    itens.value.forEach(i => s.add(i._setor || 'Não especificado'))
    return Array.from(s).sort()
  })

  const limparVencimentos = async () => {
    brutos.value = []
    try {
      await db.vencimentos.clear()
      registrarAlteracao('vencimentos apagados')
    } catch (e) {
      console.error('Erro ao limpar vencimentos do IndexedDB', e)
    }
  }

  return {
    itens,
    analise,
    setores,
    processarExcelVencimentos,
    carregarVencimentosPersistidos,
    limparVencimentos,
    fotos,
    carregarFotos,
    itensDasFotos,
    apagarFoto
  }
})
