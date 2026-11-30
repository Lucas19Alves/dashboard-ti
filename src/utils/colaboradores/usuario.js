// O ERP exporta o usuário como "5485398 (GISELE FERREIRA DE NORONHA)"; algumas telas (Papa-Fila) põem
// um prefixo antes da matrícula: "0*5485398 (GISELE ...)", "1*5485398 (...)". O prefixo não faz parte
// da matrícula e é ignorado, para a mesma pessoa não virar várias.
// Separa matrícula e nome para exibição; mantém o texto original quando não segue o padrão.
const PREFIXO = String.raw`(?:\d+\s*\*\s*)?`
const PADRAO = new RegExp(String.raw`^\s*${PREFIXO}(\d+)\s*[-–(]\s*(.*?)\s*\)?\s*$`)
const SO_MATRICULA = new RegExp(String.raw`^\s*${PREFIXO}(\d+)\s*$`)

const capitalizar = texto => texto
  .toLowerCase()
  .replace(/(^|[\s/-])(\p{L})/gu, (_, sep, letra) => sep + letra.toUpperCase())
  .replace(/\b(Da|De|Do|Das|Dos|E)\b/g, p => p.toLowerCase())

export const separarUsuario = (valor) => {
  const original = String(valor ?? '').trim()
  const m = original.match(PADRAO)
  if (m && m[2]) return { original, matricula: m[1], nome: capitalizar(m[2]) }
  const so = original.match(SO_MATRICULA)
  if (so) return { original, matricula: so[1], nome: '' }
  return { original, matricula: '', nome: original }
}

// Chave da pessoa, a mesma em todo o sistema: a matrícula quando há; senão o texto em minúsculas,
// sem acentos e sem espaços sobrando.
export const chaveUsuario = (valor) => {
  const { matricula, original } = separarUsuario(valor)
  return matricula || original.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ')
}

// Texto curto para gráficos e impressão: "Gisele Ferreira de Noronha (5485398)".
export const rotuloUsuario = (valor) => {
  const { matricula, nome, original } = separarUsuario(valor)
  if (nome && matricula) return `${nome} (${matricula})`
  // Só o nome, como vem nas tarefas e baixas do RUB ("MARIA CLARA SOUZA"): mesma grafia das auditorias.
  const so = nome || matricula || original
  return /\p{Lu}/u.test(so) && !/\p{Ll}/u.test(so) ? capitalizar(so) : so
}
