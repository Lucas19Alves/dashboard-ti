// Formatação de números para a tela e os relatórios (pt-BR). Valor inválido vira 0.
const valor = v => Number(v) || 0

// 12.345
export const inteiro = v => valor(v).toLocaleString('pt-BR')

// 12.345,6 (até `casas` decimais, sem zeros sobrando)
export const numero = (v, casas = 0) => valor(v).toLocaleString('pt-BR', { maximumFractionDigits: casas })

// R$ 1.234,56
export const reais = v => valor(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// R$ 1.235 (sem centavos: para totais e cartões)
export const reaisInteiros = v => valor(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
