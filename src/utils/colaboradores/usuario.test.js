import { describe, expect, it } from 'vitest'
import { chaveUsuario, rotuloUsuario, separarUsuario } from './usuario'

describe('separarUsuario', () => {
  it('separa matrícula e nome do padrão do ERP', () => {
    expect(separarUsuario('5485398 (GISELE FERREIRA DE NORONHA)')).toEqual({
      original: '5485398 (GISELE FERREIRA DE NORONHA)',
      matricula: '5485398',
      nome: 'Gisele Ferreira de Noronha'
    })
  })

  it('aceita variações e textos fora do padrão', () => {
    expect(separarUsuario('123 - JOAO DA SILVA').nome).toBe('Joao da Silva')
    expect(separarUsuario('987654')).toMatchObject({ matricula: '987654', nome: '' })
    expect(separarUsuario('Ana Souza')).toMatchObject({ matricula: '', nome: 'Ana Souza' })
  })

  it('ignora o prefixo "0*"/"1*" antes da matrícula (Papa-Fila do RUB)', () => {
    expect(separarUsuario('0*5485398 (GISELE FERREIRA DE NORONHA)')).toMatchObject({ matricula: '5485398', nome: 'Gisele Ferreira de Noronha' })
    expect(separarUsuario('1*5485398 (GISELE FERREIRA DE NORONHA)').matricula).toBe('5485398')
    expect(separarUsuario('0*5485398').matricula).toBe('5485398')
    const chaves = ['5485398 (GISELE FERREIRA DE NORONHA)', '0*5485398 (GISELE FERREIRA DE NORONHA)', '1*5485398 (GISELE FERREIRA DE NORONHA)'].map(chaveUsuario)
    expect(new Set(chaves).size).toBe(1)
    expect(chaveUsuario('Ana  Souza')).toBe('ana souza')
  })

  it('gera rótulo curto', () => {
    expect(rotuloUsuario('5485398 (GISELE FERREIRA DE NORONHA)')).toBe('Gisele Ferreira de Noronha (5485398)')
    expect(rotuloUsuario('Ana')).toBe('Ana')
    expect(rotuloUsuario('MARIA CLARA DA SOUZA')).toBe('Maria Clara da Souza')
  })
})
